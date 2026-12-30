import { Injectable, Logger } from '@nestjs/common'
import { runWithCorrelationId } from '../common/correlation/correlation-context'
import { TreasuryCallsService } from '../treasury/treasury-calls.service'
import { DisbursementResultsService } from './disbursement-results.service'
import { DisbursementTurn, OutboxService } from './outbox.service'

const MAX_MESSAGES_PER_RUN = 20

@Injectable()
export class DisbursementsService {
    private readonly logger = new Logger(DisbursementsService.name)

    constructor(
        private readonly outboxService: OutboxService,
        private readonly resultsService: DisbursementResultsService,
        private readonly treasuryCalls: TreasuryCallsService,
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
        const result = await this.treasuryCalls.lookUpPayment(turn)
        return this.resultsService.recordLookup(turn, result)
    }

    private async requestPayment(turn: DisbursementTurn): Promise<void> {
        const result = await this.treasuryCalls.requestPayment(turn)
        await this.resultsService.recordPayment(turn, result)
    }
}
