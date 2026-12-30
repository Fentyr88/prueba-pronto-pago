import { Injectable } from '@nestjs/common'
import { NegotiationStatus } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import { DomainError } from '../common/errors/domain-error'
import { IdempotencyService } from '../common/idempotency/idempotency.service'
import { IdempotentRequest } from '../common/idempotency/idempotent.decorator'
import { NegotiationStatusResponse } from './dto/negotiation-status.dto'
import { NegotiationQueriesService, PaymentCheck } from './negotiation-queries.service'
import { NegotiationTransitionsService } from './negotiation-transitions.service'

const findPaymentRejection = (
    { answer, cycle }: PaymentCheck,
    currentCycle: number,
): DomainError | undefined => {
    if (answer === 'UNANSWERED' || cycle !== currentCycle) {
        return new DomainError('TREASURY_STATUS_UNKNOWN')
    }
    return answer === 'PAID' ? new DomainError('PAYMENT_ALREADY_EXECUTED') : undefined
}

@Injectable()
export class NegotiationOperatorService {
    constructor(
        private readonly idempotencyService: IdempotencyService,
        private readonly queriesService: NegotiationQueriesService,
        private readonly transitionsService: NegotiationTransitionsService,
        private readonly clock: ClockService,
    ) {}

    retryDisbursement(
        operatorId: string,
        request: IdempotentRequest,
        id: string,
    ): Promise<NegotiationStatusResponse> {
        return this.idempotencyService.execute(operatorId, request, async tx => {
            const negotiation = await this.transitionsService.lockWithMessage(tx, id)
            if (!negotiation) {
                return new DomainError('NEGOTIATION_NOT_FOUND')
            }
            if (negotiation.status !== NegotiationStatus.DISBURSEMENT_FAILED) {
                return new DomainError('NEGOTIATION_NOT_RETRYABLE')
            }
            await this.transitionsService.retry(tx, negotiation, {
                actor: operatorId,
                occurredAt: this.clock.now(),
            })
            return { id, status: NegotiationStatus.DISBURSING }
        })
    }

    async closeNegotiation(
        operatorId: string,
        request: IdempotentRequest,
        id: string,
    ): Promise<NegotiationStatusResponse> {
        const storedResponse =
            await this.idempotencyService.findStoredResponse<NegotiationStatusResponse>(
                operatorId,
                request,
            )
        if (storedResponse) {
            return storedResponse
        }

        const paymentCheck = await this.queriesService.checkPayment(id)
        return this.idempotencyService.execute(operatorId, request, async tx => {
            const negotiation = await this.transitionsService.lockWithMessage(tx, id)
            if (negotiation?.status !== NegotiationStatus.DISBURSEMENT_FAILED) {
                return new DomainError('NEGOTIATION_NOT_CLOSABLE')
            }
            const currentCycle = await this.transitionsService.getLastCycle(tx, id)
            const rejection = findPaymentRejection(paymentCheck, currentCycle)
            if (rejection) {
                return rejection
            }
            await this.transitionsService.close(tx, negotiation, {
                actor: operatorId,
                occurredAt: this.clock.now(),
            })
            return { id, status: NegotiationStatus.CLOSED }
        })
    }
}
