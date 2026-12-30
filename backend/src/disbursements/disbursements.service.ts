import { Injectable, Logger } from '@nestjs/common'
import { DisbursementOutcome } from '@prisma/client'
import { runWithCorrelationId } from '../common/correlation/correlation-context'
import { withTimeout } from '../common/with-timeout'
import { EnvironmentVariables } from '../config/environment-variables'
import { TreasuryRejectionError, TreasuryTransientError } from '../treasury/treasury-errors'
import { TreasuryGateway } from '../treasury/treasury.gateway'
import {
    DisbursementResultsService,
    LookupResult,
    PaymentResult,
} from './disbursement-results.service'
import { DisbursementTurn, OutboxService } from './outbox.service'

const MAX_MESSAGES_PER_RUN = 20

const toFailedPayment = (error: unknown): PaymentResult => {
    if (error instanceof TreasuryRejectionError) {
        return { outcome: DisbursementOutcome.PERMANENT_REJECTION }
    }
    return error instanceof TreasuryTransientError
        ? { outcome: DisbursementOutcome.TRANSIENT_ERROR }
        : { outcome: DisbursementOutcome.UNKNOWN }
}

@Injectable()
export class DisbursementsService {
    private readonly logger = new Logger(DisbursementsService.name)

    constructor(
        private readonly outboxService: OutboxService,
        private readonly resultsService: DisbursementResultsService,
        private readonly treasury: TreasuryGateway,
        private readonly environment: EnvironmentVariables,
    ) {}

    async processPendingMessages(): Promise<void> {
        for (let processed = 0; processed < MAX_MESSAGES_PER_RUN; processed++) {
            const message = await this.outboxService.claimNextMessage()
            if (!message) {
                return
            }
            const { turn, correlationId } = message
            if (turn) {
                await runWithCorrelationId(correlationId, () => this.disburse(turn))
            }
        }
    }

    private async disburse(turn: DisbursementTurn): Promise<void> {
        try {
            const payableTurn = turn.needsLookup ? await this.lookUpPayment(turn) : turn
            if (payableTurn) {
                await this.requestPayment(payableTurn)
            }
        } catch (error) {
            const { negotiationId } = turn
            const errorName = error instanceof Error ? error.name : 'UnknownError'
            this.logger.error({ event: 'disbursement_interrupted', negotiationId, errorName })
        }
    }

    private async lookUpPayment(turn: DisbursementTurn): Promise<DisbursementTurn | null> {
        const startedAt = Date.now()
        const result = await this.limitTime(this.treasury.findPaymentId(turn.reference)).then(
            (paymentId): LookupResult =>
                paymentId === null ? { answer: 'NOT_PAID' } : { answer: 'PAID', paymentId },
            (): LookupResult => ({ answer: 'UNANSWERED' }),
        )
        this.logAnswer('payment_looked_up', turn, { ...result, startedAt })
        return this.resultsService.recordLookup(turn, result)
    }

    private async requestPayment(turn: DisbursementTurn): Promise<void> {
        const { reference, amount } = turn
        const startedAt = Date.now()
        const result = await this.limitTime(this.treasury.pay({ reference, amount })).then(
            (paymentId): PaymentResult => ({ outcome: DisbursementOutcome.SUCCEEDED, paymentId }),
            toFailedPayment,
        )
        this.logAnswer('payment_requested', turn, { ...result, startedAt })
        await this.resultsService.recordPayment(turn, result)
    }

    private limitTime<T>(call: Promise<T>): Promise<T> {
        return withTimeout(call, this.environment.TREASURY_TIMEOUT_SECONDS * 1000)
    }

    private logAnswer(
        event: string,
        { negotiationId }: DisbursementTurn,
        { startedAt, ...result }: (LookupResult | PaymentResult) & { startedAt: number },
    ): void {
        const durationMilliseconds = Date.now() - startedAt
        this.logger.log({ event, negotiationId, ...result, durationMilliseconds })
    }
}
