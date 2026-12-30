import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { Negotiation, NegotiationStatus, Prisma } from '@prisma/client'
import { SupplierUser } from '../auth/authenticated-user'
import { ClockService } from '../common/clock/clock.service'
import { DomainError } from '../common/errors/domain-error'
import { IdempotencyService } from '../common/idempotency/idempotency.service'
import { IdempotentRequest } from '../common/idempotency/idempotent.decorator'
import { CreditLinesService } from '../credit-lines/credit-lines.service'
import {
    EligibleInvoice,
    EvaluatedInvoice,
    InvoicesService,
    RejectedInvoice,
} from '../invoices/invoices.service'
import { CalendarDate, getQuoteExpiry } from '../pricing/business-date'
import { calculatePricingTotals, PricingTotals } from '../pricing/invoice-pricing'
import { NegotiationStatusResponse } from './dto/negotiation-status.dto'
import { QuoteResponse } from './dto/quote-response.dto'
import {
    INVOICES_IN_ORDER,
    StatusChange,
    StoredQuote,
    toQuoteResponse,
    toStatusEvent,
} from './negotiations.mapper'

type RejectionReason = RejectedInvoice['reason'] | 'MIXED_PAYERS'

interface Quote {
    id: string
    payerId: string
    valueDate: CalendarDate
    quotedAt: Date
    expiresAt: Date
    totals: PricingTotals
    invoices: EligibleInvoice[]
}

const REJECTION_MESSAGES: Record<RejectionReason, string> = {
    INVOICE_NOT_FOUND: 'The invoice does not exist.',
    INVOICE_BLOCKED: 'The invoice is blocked.',
    INVOICE_ALREADY_NEGOTIATED: 'The invoice was already negotiated.',
    INVOICE_IN_ACTIVE_NEGOTIATION: 'The invoice is reserved by another negotiation.',
    AMOUNT_BELOW_MINIMUM: 'The invoice amount is below 100.00.',
    TERM_TOO_SHORT: 'The invoice is due in less than 10 days.',
    TERM_TOO_LONG: 'The invoice is due in more than 120 days.',
    NET_NOT_POSITIVE: 'The invoice would leave nothing to pay.',
    MIXED_PAYERS: 'All the invoices must belong to the same payer.',
}

const isEligible = (invoice: EvaluatedInvoice): invoice is EligibleInvoice => 'pricing' in invoice

const findRejections = (
    invoices: EvaluatedInvoice[],
): { invoiceId: string; reason: RejectionReason }[] => {
    const eligible = invoices.filter(isEligible)
    if (eligible.length < invoices.length) {
        return invoices.filter(invoice => 'reason' in invoice)
    }
    const hasMixedPayers = new Set(eligible.map(invoice => invoice.payerId)).size > 1
    return hasMixedPayers
        ? eligible.map(({ invoiceId }) => ({ invoiceId, reason: 'MIXED_PAYERS' }))
        : []
}

const createIneligibleError = (
    rejections: { invoiceId: string; reason: RejectionReason }[],
): DomainError =>
    new DomainError(
        'INVOICES_NOT_ELIGIBLE',
        rejections.map(rejection => ({
            ...rejection,
            message: REJECTION_MESSAGES[rejection.reason],
        })),
    )

const findStateRejection = (
    { status, expiresAt }: Negotiation,
    now: Date,
): DomainError | undefined => {
    const isExpired = status === NegotiationStatus.QUOTED && now >= expiresAt
    if (isExpired || status === NegotiationStatus.EXPIRED) {
        return new DomainError('QUOTE_EXPIRED')
    }
    return status === NegotiationStatus.QUOTED
        ? undefined
        : new DomainError('NEGOTIATION_NOT_CONFIRMABLE')
}

@Injectable()
export class NegotiationsService {
    constructor(
        private readonly idempotencyService: IdempotencyService,
        private readonly invoicesService: InvoicesService,
        private readonly creditLinesService: CreditLinesService,
        private readonly clock: ClockService,
    ) {}

    createQuote(
        supplier: SupplierUser,
        request: IdempotentRequest,
        invoiceIds: readonly string[],
    ): Promise<QuoteResponse> {
        return this.idempotencyService.execute(supplier.id, request, async tx => {
            const quotedAt = this.clock.now()
            const { valueDate, invoices } = await this.invoicesService.evaluateBatch(tx, {
                supplierId: supplier.supplierId,
                invoiceIds,
                evaluatedAt: quotedAt,
            })
            const rejections = findRejections(invoices)
            const eligible = invoices.filter(isEligible)
            const [firstInvoice] = eligible
            if (rejections.length > 0 || !firstInvoice) {
                return createIneligibleError(rejections)
            }
            const quote = {
                id: randomUUID(),
                payerId: firstInvoice.payerId,
                valueDate,
                quotedAt,
                expiresAt: getQuoteExpiry(quotedAt, valueDate),
                totals: calculatePricingTotals(eligible.map(invoice => invoice.pricing)),
                invoices: eligible,
            }
            return toQuoteResponse(await this.storeQuote(tx, supplier, quote), quotedAt)
        })
    }

    confirmQuote(
        supplier: SupplierUser,
        request: IdempotentRequest,
        id: string,
    ): Promise<NegotiationStatusResponse> {
        return this.idempotencyService.execute(supplier.id, request, async tx => {
            const quote = await this.lockNegotiation(tx, supplier.supplierId, id)
            if (!quote) {
                return new DomainError('NEGOTIATION_NOT_FOUND')
            }
            const confirmedAt = this.clock.now()
            const rejection =
                findStateRejection(quote, confirmedAt) ??
                (await this.reserveQuote(tx, supplier.id, { quote, confirmedAt }))
            return rejection ?? { id, status: NegotiationStatus.CONFIRMED }
        })
    }

    cancelNegotiation(
        supplier: SupplierUser,
        request: IdempotentRequest,
        id: string,
    ): Promise<NegotiationStatusResponse> {
        return this.idempotencyService.execute(supplier.id, request, async tx => {
            const negotiation = await this.lockNegotiation(tx, supplier.supplierId, id)
            if (!negotiation) {
                return new DomainError('NEGOTIATION_NOT_FOUND')
            }
            if (negotiation.status !== NegotiationStatus.CONFIRMED) {
                return new DomainError('NEGOTIATION_NOT_CANCELLABLE')
            }
            await this.releaseNegotiation(tx, negotiation, {
                from: NegotiationStatus.CONFIRMED,
                to: NegotiationStatus.CANCELLED,
                actor: supplier.id,
                occurredAt: this.clock.now(),
            })
            return { id, status: NegotiationStatus.CANCELLED }
        })
    }

    private async lockNegotiation(
        tx: Prisma.TransactionClient,
        supplierId: string,
        id: string,
    ): Promise<StoredQuote | null> {
        await tx.$queryRaw`
            SELECT id FROM negotiation WHERE id = ${id}::uuid AND supplier_id = ${supplierId}
            FOR NO KEY UPDATE`
        return tx.negotiation.findUnique({
            where: { id, supplierId },
            include: INVOICES_IN_ORDER,
        })
    }

    private async reserveQuote(
        tx: Prisma.TransactionClient,
        actor: string,
        { quote, confirmedAt }: { quote: StoredQuote; confirmedAt: Date },
    ): Promise<DomainError | undefined> {
        const rejections = findRejections(
            await this.invoicesService.lockAndRevalidateBatch(tx, quote),
        )
        if (rejections.length > 0) {
            return createIneligibleError(rejections)
        }
        const hasCredit = await this.creditLinesService.reserve(tx, {
            payerId: quote.payerId,
            negotiationId: quote.id,
            amount: quote.totalAmount,
            actor,
            occurredAt: confirmedAt,
        })
        if (!hasCredit) {
            return new DomainError('INSUFFICIENT_CREDIT')
        }

        await this.changeStatus(
            tx,
            quote.id,
            {
                from: NegotiationStatus.QUOTED,
                to: NegotiationStatus.CONFIRMED,
                actor,
                occurredAt: confirmedAt,
            },
            { reservedAt: confirmedAt },
        )
        return undefined
    }

    private async releaseNegotiation(
        tx: Prisma.TransactionClient,
        { id, payerId, totalAmount, invoices }: StoredQuote,
        change: StatusChange,
    ): Promise<void> {
        const { actor, occurredAt } = change
        await this.invoicesService.lockInvoices(
            tx,
            invoices.map(invoice => invoice.invoiceId),
        )
        await this.creditLinesService.release(tx, {
            payerId,
            negotiationId: id,
            amount: totalAmount,
            actor,
            occurredAt,
        })
        await this.changeStatus(tx, id, change, { releasedAt: occurredAt })
    }

    private async changeStatus(
        tx: Prisma.TransactionClient,
        id: string,
        change: StatusChange,
        invoiceDates: { reservedAt: Date } | { releasedAt: Date },
    ): Promise<void> {
        await tx.negotiation.update({
            where: { id, status: change.from },
            data: {
                status: change.to,
                invoices: { updateMany: { where: {}, data: invoiceDates } },
                events: { create: toStatusEvent(change) },
            },
        })
    }

    private async storeQuote(
        tx: Prisma.TransactionClient,
        supplier: SupplierUser,
        { totals, valueDate, invoices, ...quote }: Quote,
    ): Promise<StoredQuote> {
        return tx.negotiation.create({
            data: {
                ...quote,
                supplierId: supplier.supplierId,
                valueDate: new Date(valueDate),
                totalAmount: totals.amount,
                totalDiscount: totals.discount,
                totalFee: totals.fee,
                totalNet: totals.net,
                paymentReference: quote.id,
                invoices: {
                    create: invoices.map(({ invoiceId, pricing }) => ({ invoiceId, ...pricing })),
                },
                events: {
                    create: toStatusEvent({
                        to: NegotiationStatus.QUOTED,
                        actor: supplier.id,
                        occurredAt: quote.quotedAt,
                    }),
                },
            },
            include: INVOICES_IN_ORDER,
        })
    }
}
