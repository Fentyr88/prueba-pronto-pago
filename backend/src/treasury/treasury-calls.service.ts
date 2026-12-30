import { Injectable, Logger } from '@nestjs/common'
import { DisbursementOutcome, Prisma } from '@prisma/client'
import { withTimeout } from '../common/with-timeout'
import { EnvironmentVariables } from '../config/environment-variables'
import { TreasuryRejectionError, TreasuryTransientError } from './treasury-errors'
import { TreasuryGateway } from './treasury.gateway'

export type LookupResult =
    { answer: 'PAID'; paymentId: string } | { answer: 'NOT_PAID' } | { answer: 'UNANSWERED' }

export type PaymentResult =
    | { outcome: typeof DisbursementOutcome.SUCCEEDED; paymentId: string }
    | { outcome: Exclude<DisbursementOutcome, 'SUCCEEDED'> }

interface PaymentKey {
    negotiationId: string
    reference: string
}

const toFailedPayment = (error: unknown): PaymentResult => {
    if (error instanceof TreasuryRejectionError) {
        return { outcome: DisbursementOutcome.PERMANENT_REJECTION }
    }
    return error instanceof TreasuryTransientError
        ? { outcome: DisbursementOutcome.TRANSIENT_ERROR }
        : { outcome: DisbursementOutcome.UNKNOWN }
}

@Injectable()
export class TreasuryCallsService {
    private readonly logger = new Logger(TreasuryCallsService.name)

    constructor(
        private readonly treasury: TreasuryGateway,
        private readonly environment: EnvironmentVariables,
    ) {}

    async lookUpPayment({ negotiationId, reference }: PaymentKey): Promise<LookupResult> {
        const startedAt = Date.now()
        const result = await this.limitTime(this.treasury.findPaymentId(reference)).then(
            (paymentId): LookupResult =>
                paymentId === null ? { answer: 'NOT_PAID' } : { answer: 'PAID', paymentId },
            (): LookupResult => ({ answer: 'UNANSWERED' }),
        )
        this.logAnswer('payment_looked_up', negotiationId, { ...result, startedAt })
        return result
    }

    async requestPayment({
        negotiationId,
        reference,
        amount,
    }: PaymentKey & { amount: Prisma.Decimal }): Promise<PaymentResult> {
        const startedAt = Date.now()
        const result = await this.limitTime(this.treasury.pay({ reference, amount })).then(
            (paymentId): PaymentResult => ({ outcome: DisbursementOutcome.SUCCEEDED, paymentId }),
            toFailedPayment,
        )
        this.logAnswer('payment_requested', negotiationId, { ...result, startedAt })
        return result
    }

    private limitTime<T>(call: Promise<T>): Promise<T> {
        return withTimeout(call, this.environment.TREASURY_TIMEOUT_SECONDS * 1000)
    }

    private logAnswer(
        event: string,
        negotiationId: string,
        { startedAt, ...result }: (LookupResult | PaymentResult) & { startedAt: number },
    ): void {
        const durationMilliseconds = Date.now() - startedAt
        this.logger.log({ event, negotiationId, ...result, durationMilliseconds })
    }
}
