import { Injectable } from '@nestjs/common'
import { InvoiceStatus, NegotiationStatus, Prisma } from '@prisma/client'
import { getCorrelationId } from '../common/correlation/correlation-context'
import { EnvironmentVariables } from '../config/environment-variables'
import { CreditChange, CreditLinesService } from '../credit-lines/credit-lines.service'
import { InvoicesService } from '../invoices/invoices.service'
import type { TreasuryEventType } from './dto/negotiation-detail.dto'
import { INVOICES_IN_ORDER, StatusChange, StoredQuote, toStatusEvent } from './negotiations.mapper'

type ChangeAuthor = Pick<StatusChange, 'actor' | 'occurredAt'>

const toCreditChange = (negotiation: StoredQuote, author: ChangeAuthor): CreditChange => ({
    payerId: negotiation.payerId,
    negotiationId: negotiation.id,
    amount: negotiation.totalAmount,
    ...author,
})

const getInvoiceIds = ({ invoices }: StoredQuote): string[] =>
    invoices.map(invoice => invoice.invoiceId)

@Injectable()
export class NegotiationTransitionsService {
    constructor(
        private readonly invoicesService: InvoicesService,
        private readonly creditLinesService: CreditLinesService,
        private readonly environment: EnvironmentVariables,
    ) {}

    async lock(
        tx: Prisma.TransactionClient,
        { id, supplierId }: { id: string; supplierId?: string },
    ): Promise<StoredQuote | null> {
        const ownedBySupplier = supplierId
            ? Prisma.sql`AND supplier_id = ${supplierId}`
            : Prisma.empty
        await tx.$queryRaw`
            SELECT id FROM negotiation WHERE id = ${id}::uuid ${ownedBySupplier}
            FOR NO KEY UPDATE`
        return tx.negotiation.findUnique({
            where: { id, supplierId },
            include: INVOICES_IN_ORDER,
        })
    }

    async lockWithMessage(tx: Prisma.TransactionClient, id: string): Promise<StoredQuote | null> {
        await tx.$queryRaw`
            SELECT id FROM outbox_message WHERE negotiation_id = ${id}::uuid FOR NO KEY UPDATE`
        return this.lock(tx, { id })
    }

    async getLastCycle(tx: Prisma.TransactionClient, negotiationId: string): Promise<number> {
        const { _max } = await tx.disbursementAttempt.aggregate({
            where: { negotiationId },
            _max: { cycle: true },
        })
        return _max.cycle ?? 0
    }

    async confirm(
        tx: Prisma.TransactionClient,
        quote: StoredQuote,
        author: ChangeAuthor,
    ): Promise<boolean> {
        const hasCredit = await this.creditLinesService.reserve(tx, toCreditChange(quote, author))
        if (!hasCredit) {
            return false
        }
        const availableAt = new Date(
            Date.now() + this.environment.DISBURSEMENT_DELAY_SECONDS * 1000,
        )
        await this.changeStatus(
            tx,
            quote.id,
            { from: NegotiationStatus.QUOTED, to: NegotiationStatus.CONFIRMED, ...author },
            {
                invoices: { updateMany: { where: {}, data: { reservedAt: author.occurredAt } } },
                outboxMessages: {
                    create: { availableAt, correlationId: getCorrelationId() ?? '' },
                },
            },
        )
        return true
    }

    async cancel(
        tx: Prisma.TransactionClient,
        negotiation: StoredQuote,
        author: ChangeAuthor,
    ): Promise<void> {
        await this.release(tx, negotiation, {
            from: NegotiationStatus.CONFIRMED,
            to: NegotiationStatus.CANCELLED,
            ...author,
        })
    }

    async close(
        tx: Prisma.TransactionClient,
        negotiation: StoredQuote,
        author: ChangeAuthor,
    ): Promise<void> {
        await this.release(tx, negotiation, {
            from: NegotiationStatus.DISBURSEMENT_FAILED,
            to: NegotiationStatus.CLOSED,
            ...author,
        })
    }

    async retry(
        tx: Prisma.TransactionClient,
        { id }: StoredQuote,
        author: ChangeAuthor,
    ): Promise<void> {
        const now = new Date()
        const cycle = (await this.getLastCycle(tx, id)) + 1
        await this.changeStatus(
            tx,
            id,
            {
                from: NegotiationStatus.DISBURSEMENT_FAILED,
                to: NegotiationStatus.DISBURSING,
                ...author,
            },
            {
                attempts: { create: { cycle, number: 1, leaseExpiresAt: now } },
                outboxMessages: {
                    updateMany: {
                        where: {},
                        data: {
                            availableAt: now,
                            processedAt: null,
                            leaseExpiresAt: null,
                            payOn: null,
                            correlationId: getCorrelationId() ?? '',
                        },
                    },
                },
            },
        )
    }

    async startDisbursement(
        tx: Prisma.TransactionClient,
        negotiation: StoredQuote,
        author: ChangeAuthor,
    ): Promise<void> {
        await this.changeStatus(tx, negotiation.id, {
            from: NegotiationStatus.CONFIRMED,
            to: NegotiationStatus.DISBURSING,
            ...author,
        })
    }

    async completeDisbursement(
        tx: Prisma.TransactionClient,
        negotiation: StoredQuote,
        author: ChangeAuthor,
    ): Promise<void> {
        const invoiceIds = getInvoiceIds(negotiation)
        await this.invoicesService.lockInvoices(tx, invoiceIds)
        await tx.invoice.updateMany({
            where: { id: { in: invoiceIds } },
            data: { status: InvoiceStatus.NEGOTIATED },
        })
        await this.creditLinesService.use(tx, toCreditChange(negotiation, author))
        await this.changeStatus(
            tx,
            negotiation.id,
            { from: NegotiationStatus.DISBURSING, to: NegotiationStatus.DISBURSED, ...author },
            { treasuryPaymentId: negotiation.treasuryPaymentId },
        )
    }

    async failDisbursement(
        tx: Prisma.TransactionClient,
        negotiation: StoredQuote,
        author: ChangeAuthor,
    ): Promise<void> {
        await this.changeStatus(tx, negotiation.id, {
            from: NegotiationStatus.DISBURSING,
            to: NegotiationStatus.DISBURSEMENT_FAILED,
            ...author,
        })
    }

    async recordTreasuryEvent(
        tx: Prisma.TransactionClient,
        negotiationId: string,
        type: TreasuryEventType,
        author: ChangeAuthor,
    ): Promise<void> {
        await tx.negotiationEvent.create({
            data: { negotiationId, type, correlationId: getCorrelationId() ?? '', ...author },
        })
    }

    private async release(
        tx: Prisma.TransactionClient,
        negotiation: StoredQuote,
        change: StatusChange,
    ): Promise<void> {
        const { actor, occurredAt } = change
        await this.invoicesService.lockInvoices(tx, getInvoiceIds(negotiation))
        await this.creditLinesService.release(
            tx,
            toCreditChange(negotiation, { actor, occurredAt }),
        )
        await this.changeStatus(tx, negotiation.id, change, {
            invoices: { updateMany: { where: {}, data: { releasedAt: occurredAt } } },
        })
    }

    private async changeStatus(
        tx: Prisma.TransactionClient,
        id: string,
        change: StatusChange,
        otherChanges: Prisma.NegotiationUpdateInput = {},
    ): Promise<void> {
        await tx.negotiation.update({
            where: { id, status: change.from },
            data: { ...otherChanges, status: change.to, events: { create: toStatusEvent(change) } },
        })
    }
}
