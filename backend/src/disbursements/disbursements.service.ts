import { Injectable, Logger } from '@nestjs/common'
import { runWithCorrelationId } from '../common/correlation/correlation-context'
import { TreasuryGateway } from '../treasury/treasury.gateway'
import { OutboxService, PendingPayment } from './outbox.service'

const MAX_MESSAGES_PER_RUN = 20

@Injectable()
export class DisbursementsService {
    private readonly logger = new Logger(DisbursementsService.name)

    constructor(
        private readonly outboxService: OutboxService,
        private readonly treasury: TreasuryGateway,
    ) {}

    async processPendingMessages(): Promise<void> {
        for (let processed = 0; processed < MAX_MESSAGES_PER_RUN; processed++) {
            const message = await this.outboxService.claimNextMessage()
            if (!message) {
                return
            }
            const { payment, correlationId } = message
            if (payment) {
                await runWithCorrelationId(correlationId, () => this.disburse(payment))
            }
        }
    }

    private async disburse(payment: PendingPayment): Promise<void> {
        const { negotiationId } = payment
        const startedAt = Date.now()
        try {
            const paymentId = await this.findOrRequestPayment(payment)
            await this.outboxService.completePayment(payment, paymentId)
            const durationMs = Date.now() - startedAt
            this.logger.log({
                event: 'disbursement_completed',
                negotiationId,
                paymentId,
                durationMs,
            })
        } catch (error) {
            const errorName = error instanceof Error ? error.name : 'UnknownError'
            this.logger.error({ event: 'disbursement_interrupted', negotiationId, errorName })
        }
    }

    private async findOrRequestPayment(payment: PendingPayment): Promise<string> {
        const { reference, amount, isResumed } = payment
        const existingPaymentId = isResumed ? await this.treasury.findPaymentId(reference) : null
        return existingPaymentId ?? this.treasury.pay({ reference, amount })
    }
}
