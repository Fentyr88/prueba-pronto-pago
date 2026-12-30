import { Injectable } from '@nestjs/common'
import { ClockService } from '../common/clock/clock.service'
import { EnvironmentVariables } from '../config/environment-variables'
import { PrismaService } from '../prisma/prisma.service'
import { TreasuryRejectionError, TreasuryTransientError } from './treasury-errors'
import { TreasuryGateway, TreasuryPaymentRequest } from './treasury.gateway'

@Injectable()
export class SimulatedTreasury extends TreasuryGateway {
    private readonly failuresByReference = new Map<string, number>()

    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
        private readonly environment: EnvironmentVariables,
    ) {
        super()
    }

    async pay(request: TreasuryPaymentRequest): Promise<string> {
        const { TREASURY_MODE } = this.environment
        if (TREASURY_MODE === 'PERMANENT_REJECTION') {
            throw new TreasuryRejectionError('The payment was rejected.')
        }
        if (TREASURY_MODE === 'TRANSIENT_ERROR') {
            this.failWhileFailuresRemain(request.reference)
        }
        const paymentId = await this.executePayment(request)
        return TREASURY_MODE === 'TIMEOUT_AFTER_SUCCESS' ? this.neverAnswer() : paymentId
    }

    async findPaymentId(reference: string): Promise<string | null> {
        const payment = await this.prisma.treasuryPayment.findUnique({ where: { reference } })
        return payment?.id ?? null
    }

    private failWhileFailuresRemain(reference: string): void {
        const failures = this.failuresByReference.get(reference) ?? 0
        if (failures < this.environment.TREASURY_TRANSIENT_FAILURES) {
            this.failuresByReference.set(reference, failures + 1)
            throw new TreasuryTransientError('The treasury is temporarily unavailable.')
        }
    }

    private async executePayment({ reference, amount }: TreasuryPaymentRequest): Promise<string> {
        await this.prisma.treasuryPayment.createMany({
            data: { reference, amount, executedAt: this.clock.now() },
            skipDuplicates: true,
        })
        const payment = await this.prisma.treasuryPayment.findUniqueOrThrow({
            where: { reference },
        })
        if (!payment.amount.equals(amount)) {
            throw new TreasuryRejectionError(
                'The payment reference was already used with another amount.',
            )
        }
        return payment.id
    }

    private neverAnswer(): Promise<never> {
        return new Promise(() => undefined)
    }
}
