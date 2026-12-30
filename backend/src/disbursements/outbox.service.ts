import { Injectable } from '@nestjs/common'
import { DisbursementOutcome, NegotiationStatus, Prisma } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import { runWithCorrelationId } from '../common/correlation/correlation-context'
import { InvoicesService } from '../invoices/invoices.service'
import { NegotiationTransitionsService } from '../negotiations/negotiation-transitions.service'
import { StoredQuote, SYSTEM_ACTOR } from '../negotiations/negotiations.mapper'
import { CalendarDate, toBusinessDate } from '../pricing/business-date'
import { PrismaService, TRANSACTION_LIMITS } from '../prisma/prisma.service'

const LEASE_MILLISECONDS = 30_000

interface OutboxMessageKey {
    id: string
    negotiationId: string
    correlationId: string
}

export interface PendingPayment {
    messageId: string
    negotiationId: string
    reference: string
    amount: Prisma.Decimal
    isResumed: boolean
}

export interface ClaimedMessage {
    correlationId: string
    payment: PendingPayment | null
}

@Injectable()
export class OutboxService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
        private readonly invoicesService: InvoicesService,
        private readonly transitionsService: NegotiationTransitionsService,
    ) {}

    claimNextMessage(): Promise<ClaimedMessage | null> {
        return this.prisma.$transaction(async tx => {
            const now = this.clock.now()
            const today = toBusinessDate(now)
            if ((await this.invoicesService.findValueDate(tx, now)) !== today) {
                return null
            }
            const message = await this.lockNextMessage(tx, today)
            if (!message) {
                return null
            }
            const { correlationId } = message
            const payment = await runWithCorrelationId(correlationId, () =>
                this.openAttempt(tx, message),
            )
            return { correlationId, payment }
        }, TRANSACTION_LIMITS)
    }

    async completePayment(
        { messageId, negotiationId }: PendingPayment,
        treasuryPaymentId: string,
    ): Promise<void> {
        await this.prisma.$transaction(async tx => {
            await tx.$queryRaw`
                SELECT id FROM outbox_message WHERE id = ${messageId}::uuid FOR NO KEY UPDATE`
            const negotiation = await this.transitionsService.lock(tx, { id: negotiationId })
            if (negotiation?.status !== NegotiationStatus.DISBURSING) {
                return
            }
            await this.transitionsService.completeDisbursement(
                tx,
                { ...negotiation, treasuryPaymentId },
                this.signAsSystem(),
            )
            await tx.disbursementAttempt.updateMany({
                where: { negotiationId, outcome: null },
                data: { outcome: DisbursementOutcome.SUCCEEDED },
            })
            await this.finishMessage(tx, messageId)
        }, TRANSACTION_LIMITS)
    }

    private async lockNextMessage(
        tx: Prisma.TransactionClient,
        today: CalendarDate,
    ): Promise<OutboxMessageKey | undefined> {
        const now = new Date()
        const [message] = await tx.$queryRaw<OutboxMessageKey[]>`
            SELECT m.id, m.negotiation_id AS "negotiationId", m.correlation_id AS "correlationId"
            FROM outbox_message m JOIN negotiation n ON n.id = m.negotiation_id
            WHERE m.processed_at IS NULL AND m.available_at <= ${now}
                AND (m.lease_expires_at IS NULL OR m.lease_expires_at <= ${now})
                AND n.value_date <= ${today}::date
            ORDER BY m.available_at, m.id LIMIT 1
            FOR NO KEY UPDATE OF m SKIP LOCKED`
        return message
    }

    private async openAttempt(
        tx: Prisma.TransactionClient,
        { id: messageId, negotiationId }: OutboxMessageKey,
    ): Promise<PendingPayment | null> {
        const negotiation = await this.transitionsService.lock(tx, { id: negotiationId })
        const attempt = await tx.disbursementAttempt.findFirst({
            where: { negotiationId, outcome: null },
        })
        if (attempt && attempt.leaseExpiresAt > new Date()) {
            await this.leaseMessage(tx, messageId, attempt.leaseExpiresAt)
            return null
        }
        if (!negotiation || !(attempt || negotiation.status === NegotiationStatus.CONFIRMED)) {
            await this.finishMessage(tx, messageId)
            return null
        }

        const leaseExpiresAt = new Date(Date.now() + LEASE_MILLISECONDS)
        await this.leaseMessage(tx, messageId, leaseExpiresAt)
        await (attempt
            ? tx.disbursementAttempt.update({ where: { id: attempt.id }, data: { leaseExpiresAt } })
            : this.startFirstAttempt(tx, negotiation, leaseExpiresAt))
        return {
            messageId,
            negotiationId,
            reference: negotiation.paymentReference,
            amount: negotiation.totalNet,
            isResumed: attempt !== null,
        }
    }

    private async startFirstAttempt(
        tx: Prisma.TransactionClient,
        negotiation: StoredQuote,
        leaseExpiresAt: Date,
    ): Promise<void> {
        await this.transitionsService.startDisbursement(tx, negotiation, this.signAsSystem())
        await tx.disbursementAttempt.create({
            data: { negotiationId: negotiation.id, cycle: 1, number: 1, leaseExpiresAt },
        })
    }

    private async leaseMessage(
        tx: Prisma.TransactionClient,
        id: string,
        leaseExpiresAt: Date,
    ): Promise<void> {
        await tx.outboxMessage.update({ where: { id }, data: { leaseExpiresAt } })
    }

    private async finishMessage(tx: Prisma.TransactionClient, id: string): Promise<void> {
        await tx.outboxMessage.update({
            where: { id },
            data: { processedAt: new Date(), leaseExpiresAt: null },
        })
    }

    private signAsSystem(): { actor: string; occurredAt: Date } {
        return { actor: SYSTEM_ACTOR, occurredAt: this.clock.now() }
    }
}
