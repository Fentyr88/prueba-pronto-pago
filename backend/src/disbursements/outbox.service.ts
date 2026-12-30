import { Injectable } from '@nestjs/common'
import { DisbursementAttempt, NegotiationStatus, Prisma } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import { runWithCorrelationId } from '../common/correlation/correlation-context'
import { InvoicesService } from '../invoices/invoices.service'
import { NegotiationTransitionsService } from '../negotiations/negotiation-transitions.service'
import { StoredQuote, SYSTEM_ACTOR } from '../negotiations/negotiations.mapper'
import { CalendarDate, toBusinessDate } from '../pricing/business-date'
import { PrismaService, TRANSACTION_LIMITS } from '../prisma/prisma.service'

const LEASE_MILLISECONDS = 30_000
const PAYABLE_STATUSES: readonly NegotiationStatus[] = [
    NegotiationStatus.CONFIRMED,
    NegotiationStatus.DISBURSING,
]

interface OutboxMessageKey {
    id: string
    negotiationId: string
    correlationId: string
}

export interface DisbursementTurn {
    messageId: string
    negotiationId: string
    attemptId: string
    leaseExpiresAt: Date
    reference: string
    amount: Prisma.Decimal
    needsLookup: boolean
    payOn: CalendarDate | null
}

export interface ClaimedMessage {
    correlationId: string
    turn: DisbursementTurn | null
}

interface PaymentDay {
    today: CalendarDate
    payOn: CalendarDate | null
}

export const createLeaseExpiry = (): Date => new Date(Date.now() + LEASE_MILLISECONDS)

export const leaseMessage = async (
    tx: Prisma.TransactionClient,
    id: string,
    leaseExpiresAt: Date,
): Promise<void> => {
    await tx.outboxMessage.update({ where: { id }, data: { leaseExpiresAt } })
}

export const finishMessage = async (tx: Prisma.TransactionClient, id: string): Promise<void> => {
    await tx.outboxMessage.update({
        where: { id },
        data: { processedAt: new Date(), leaseExpiresAt: null },
    })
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
            const paymentDate = await this.invoicesService.findValueDate(tx, now)
            const paymentDay = { today, payOn: paymentDate === today ? null : paymentDate }
            const message = await this.lockNextMessage(tx, paymentDay)
            if (!message) {
                return null
            }
            const { correlationId } = message
            const turn = await runWithCorrelationId(correlationId, () =>
                this.startTurn(tx, message, paymentDay),
            )
            return { correlationId, turn }
        }, TRANSACTION_LIMITS)
    }

    private async lockNextMessage(
        tx: Prisma.TransactionClient,
        { today, payOn }: PaymentDay,
    ): Promise<OutboxMessageKey | undefined> {
        const now = new Date()
        const [message] = await tx.$queryRaw<OutboxMessageKey[]>`
            SELECT m.id, m.negotiation_id AS "negotiationId", m.correlation_id AS "correlationId"
            FROM outbox_message m JOIN negotiation n ON n.id = m.negotiation_id
            WHERE m.processed_at IS NULL AND m.available_at <= ${now}
                AND (m.lease_expires_at IS NULL OR m.lease_expires_at <= ${now})
                AND n.value_date <= ${today}::date
                AND (m.pay_on IS NULL OR m.pay_on <= ${today}::date)
                AND (n.status <> 'CONFIRMED' OR ${payOn === null})
            ORDER BY m.available_at, m.id LIMIT 1
            FOR NO KEY UPDATE OF m SKIP LOCKED`
        return message
    }

    private async startTurn(
        tx: Prisma.TransactionClient,
        { id: messageId, negotiationId }: OutboxMessageKey,
        { payOn }: PaymentDay,
    ): Promise<DisbursementTurn | null> {
        const negotiation = await this.transitionsService.lock(tx, { id: negotiationId })
        if (!negotiation || !PAYABLE_STATUSES.includes(negotiation.status)) {
            await finishMessage(tx, messageId)
            return null
        }
        const lastAttempt = await tx.disbursementAttempt.findFirst({
            where: { negotiationId },
            orderBy: [{ cycle: 'desc' }, { number: 'desc' }],
        })
        if (lastAttempt && lastAttempt.leaseExpiresAt > new Date()) {
            await leaseMessage(tx, messageId, lastAttempt.leaseExpiresAt)
            return null
        }

        const leaseExpiresAt = createLeaseExpiry()
        await leaseMessage(tx, messageId, leaseExpiresAt)
        const attempt = lastAttempt
            ? await tx.disbursementAttempt.update({
                  where: { id: lastAttempt.id },
                  data: { leaseExpiresAt },
              })
            : await this.startFirstAttempt(tx, negotiation, leaseExpiresAt)
        return {
            messageId,
            negotiationId,
            attemptId: attempt.id,
            leaseExpiresAt,
            reference: negotiation.paymentReference,
            amount: negotiation.totalNet,
            needsLookup: lastAttempt !== null,
            payOn,
        }
    }

    private async startFirstAttempt(
        tx: Prisma.TransactionClient,
        negotiation: StoredQuote,
        leaseExpiresAt: Date,
    ): Promise<DisbursementAttempt> {
        await this.transitionsService.startDisbursement(tx, negotiation, {
            actor: SYSTEM_ACTOR,
            occurredAt: this.clock.now(),
        })
        return tx.disbursementAttempt.create({
            data: { negotiationId: negotiation.id, cycle: 1, number: 1, leaseExpiresAt },
        })
    }
}
