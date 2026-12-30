import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { NegotiationStatus, Prisma } from '@prisma/client'
import { SupplierUser } from '../auth/authenticated-user'
import { ClockService } from '../common/clock/clock.service'
import { getCorrelationId } from '../common/correlation/correlation-context'
import { DomainError } from '../common/errors/domain-error'
import { IdempotencyService } from '../common/idempotency/idempotency.service'
import { IdempotentRequest } from '../common/idempotency/idempotent.decorator'
import {
    EligibleInvoice,
    EvaluatedBatch,
    InvoicesService,
    RejectedInvoice,
} from '../invoices/invoices.service'
import { CalendarDate, getQuoteExpiry } from '../pricing/business-date'
import { calculatePricingTotals, PricingTotals } from '../pricing/invoice-pricing'
import { QuoteResponse } from './dto/quote-response.dto'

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

const isEligible = (invoice: EvaluatedBatch['invoices'][number]): invoice is EligibleInvoice =>
    'pricing' in invoice

const findRejections = (
    invoices: EvaluatedBatch['invoices'],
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

const toQuoteResponse = ({
    totals,
    quotedAt,
    expiresAt,
    invoices,
    ...quote
}: Quote): QuoteResponse => ({
    ...quote,
    status: NegotiationStatus.QUOTED,
    quotedAt: quotedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    remainingSeconds: Math.floor((expiresAt.getTime() - quotedAt.getTime()) / 1000),
    totalAmount: totals.amount.toFixed(2),
    totalDiscount: totals.discount.toFixed(2),
    totalFee: totals.fee.toFixed(2),
    totalNet: totals.net.toFixed(2),
    invoices: invoices.map(({ invoiceId, pricing }) => ({
        invoiceId,
        amount: pricing.amount.toFixed(2),
        termDays: pricing.termDays,
        annualRate: pricing.annualRate.toFixed(4),
        discount: pricing.discount.toFixed(2),
        fee: pricing.fee.toFixed(2),
        net: pricing.net.toFixed(2),
    })),
})

@Injectable()
export class NegotiationsService {
    constructor(
        private readonly idempotencyService: IdempotencyService,
        private readonly invoicesService: InvoicesService,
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
                return new DomainError(
                    'INVOICES_NOT_ELIGIBLE',
                    rejections.map(rejection => ({
                        ...rejection,
                        message: REJECTION_MESSAGES[rejection.reason],
                    })),
                )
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
            await this.storeQuote(tx, supplier, quote)
            return toQuoteResponse(quote)
        })
    }

    private async storeQuote(
        tx: Prisma.TransactionClient,
        supplier: SupplierUser,
        { totals, valueDate, invoices, ...quote }: Quote,
    ): Promise<void> {
        await tx.negotiation.create({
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
                    create: {
                        type: NegotiationStatus.QUOTED,
                        toStatus: NegotiationStatus.QUOTED,
                        actor: supplier.id,
                        correlationId: getCorrelationId() ?? '',
                        occurredAt: quote.quotedAt,
                    },
                },
            },
        })
    }
}
