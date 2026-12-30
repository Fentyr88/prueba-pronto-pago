import { Injectable } from '@nestjs/common'
import { DisbursementAttempt, DisbursementOutcome, NegotiationStatus, Prisma } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import { EnvironmentVariables } from '../config/environment-variables'
import { NegotiationTransitionsService } from '../negotiations/negotiation-transitions.service'
import type { TreasuryEventType } from '../negotiations/dto/negotiation-detail.dto'
import { StoredQuote, SYSTEM_ACTOR } from '../negotiations/negotiations.mapper'
import { PrismaService, TRANSACTION_LIMITS } from '../prisma/prisma.service'
import { createLeaseExpiry, DisbursementTurn, finishMessage, leaseMessage } from './outbox.service'

const MAX_ATTEMPTS_PER_CYCLE = 3
const MAX_UNANSWERED_LOOKUPS = 3

export type LookupResult =
    { answer: 'PAID'; paymentId: string } | { answer: 'NOT_PAID' } | { answer: 'UNANSWERED' }

export type PaymentResult =
    | { outcome: typeof DisbursementOutcome.SUCCEEDED; paymentId: string }
    | { outcome: Exclude<DisbursementOutcome, 'SUCCEEDED'> }

interface TurnContext {
    tx: Prisma.TransactionClient
    turn: DisbursementTurn
    negotiation: StoredQuote
    attempt: DisbursementAttempt
}

const FAILURE_EVENTS = {
    TRANSIENT_ERROR: 'PAYMENT_TRANSIENT_ERROR',
    PERMANENT_REJECTION: 'PAYMENT_REJECTED',
    UNKNOWN: 'PAYMENT_RESULT_UNKNOWN',
} as const

@Injectable()
export class DisbursementResultsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
        private readonly transitionsService: NegotiationTransitionsService,
        private readonly environment: EnvironmentVariables,
    ) {}

    async recordPayment(turn: DisbursementTurn, result: PaymentResult): Promise<void> {
        await this.runInCurrentTurn(turn, async context => {
            const { outcome } = result
            await this.closeAttempt(context, outcome)
            if (outcome === DisbursementOutcome.SUCCEEDED) {
                return this.complete(context, result.paymentId)
            }
            await this.recordEvent(context, FAILURE_EVENTS[outcome])
            return outcome === DisbursementOutcome.PERMANENT_REJECTION
                ? this.fail(context)
                : this.waitBeforeLookup(context)
        })
    }

    async recordLookup(
        turn: DisbursementTurn,
        result: LookupResult,
    ): Promise<DisbursementTurn | null> {
        return this.runInCurrentTurn(turn, async context => {
            await this.recordEvent(context, `LOOKUP_${result.answer}`)
            if (result.answer === 'NOT_PAID') {
                return this.preparePayment(context)
            }
            await (result.answer === 'PAID'
                ? this.completeFromLookup(context, result.paymentId)
                : this.countUnansweredLookup(context))
            return null
        })
    }

    private runInCurrentTurn<T>(
        turn: DisbursementTurn,
        operation: (context: TurnContext) => Promise<T>,
    ): Promise<T | null> {
        const { messageId, negotiationId, attemptId, leaseExpiresAt } = turn
        return this.prisma.$transaction(async tx => {
            await tx.$queryRaw`
                SELECT id FROM outbox_message WHERE id = ${messageId}::uuid FOR NO KEY UPDATE`
            const negotiation = await this.transitionsService.lock(tx, { id: negotiationId })
            const attempt = await tx.disbursementAttempt.findUnique({
                where: { id: attemptId, leaseExpiresAt },
            })
            return attempt && negotiation?.status === NegotiationStatus.DISBURSING
                ? operation({ tx, turn, negotiation, attempt })
                : null
        }, TRANSACTION_LIMITS)
    }

    private async preparePayment(context: TurnContext): Promise<DisbursementTurn | null> {
        const { tx, turn, attempt } = context
        const isClosed = attempt.outcome !== null
        if (isClosed && attempt.number >= MAX_ATTEMPTS_PER_CYCLE) {
            await this.fail(context)
            return null
        }
        if (turn.payOn) {
            await this.releaseTurn(context, { payOn: new Date(turn.payOn) })
            return null
        }
        if (!isClosed) {
            return turn
        }

        const leaseExpiresAt = createLeaseExpiry()
        const { id: attemptId } = await tx.disbursementAttempt.create({
            data: {
                negotiationId: turn.negotiationId,
                cycle: attempt.cycle,
                number: attempt.number + 1,
                leaseExpiresAt,
            },
        })
        await leaseMessage(tx, turn.messageId, leaseExpiresAt)
        return { ...turn, attemptId, leaseExpiresAt }
    }

    private async completeFromLookup(context: TurnContext, paymentId: string): Promise<void> {
        if (context.attempt.outcome === null) {
            await this.closeAttempt(context, DisbursementOutcome.SUCCEEDED)
        }
        await this.complete(context, paymentId)
    }

    private async countUnansweredLookup(context: TurnContext): Promise<void> {
        const { tx, attempt } = context
        const unansweredLookups = attempt.unansweredLookups + 1
        await tx.disbursementAttempt.update({
            where: { id: attempt.id },
            data: { unansweredLookups },
        })
        const isLastLookup =
            attempt.number >= MAX_ATTEMPTS_PER_CYCLE || unansweredLookups >= MAX_UNANSWERED_LOOKUPS
        if (!isLastLookup) {
            await this.waitBeforeLookup({ ...context, attempt: { ...attempt, unansweredLookups } })
            return
        }
        if (attempt.outcome === null) {
            await this.closeAttempt(context, DisbursementOutcome.UNKNOWN)
        }
        await this.fail(context)
    }

    private async complete(
        { tx, turn, negotiation }: TurnContext,
        treasuryPaymentId: string,
    ): Promise<void> {
        await this.transitionsService.completeDisbursement(
            tx,
            { ...negotiation, treasuryPaymentId },
            this.signAsSystem(),
        )
        await finishMessage(tx, turn.messageId)
    }

    private async fail({ tx, turn, negotiation }: TurnContext): Promise<void> {
        await this.transitionsService.failDisbursement(tx, negotiation, this.signAsSystem())
        await finishMessage(tx, turn.messageId)
    }

    private async waitBeforeLookup(context: TurnContext): Promise<void> {
        const { number, unansweredLookups } = context.attempt
        const waitSeconds =
            this.environment.DISBURSEMENT_RETRY_SECONDS * 2 ** (number - 1 + unansweredLookups)
        await this.releaseTurn(context, { availableAt: new Date(Date.now() + waitSeconds * 1000) })
    }

    private async releaseTurn(
        { tx, turn }: TurnContext,
        nextDelivery: { availableAt: Date } | { payOn: Date },
    ): Promise<void> {
        await tx.disbursementAttempt.update({
            where: { id: turn.attemptId },
            data: { leaseExpiresAt: new Date() },
        })
        await tx.outboxMessage.update({
            where: { id: turn.messageId },
            data: { ...nextDelivery, leaseExpiresAt: null },
        })
    }

    private async closeAttempt(
        { tx, turn }: TurnContext,
        outcome: DisbursementOutcome,
    ): Promise<void> {
        await tx.disbursementAttempt.update({ where: { id: turn.attemptId }, data: { outcome } })
    }

    private async recordEvent({ tx, turn }: TurnContext, type: TreasuryEventType): Promise<void> {
        await this.transitionsService.recordTreasuryEvent(
            tx,
            turn.negotiationId,
            type,
            this.signAsSystem(),
        )
    }

    private signAsSystem(): { actor: string; occurredAt: Date } {
        return { actor: SYSTEM_ACTOR, occurredAt: this.clock.now() }
    }
}
