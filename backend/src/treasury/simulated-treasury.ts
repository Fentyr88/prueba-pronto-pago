import { Injectable } from '@nestjs/common'
import { ClockService } from '../common/clock/clock.service'
import { PrismaService } from '../prisma/prisma.service'
import { TreasuryGateway, TreasuryPaymentRequest } from './treasury.gateway'

@Injectable()
export class SimulatedTreasury extends TreasuryGateway {
    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
    ) {
        super()
    }

    async pay({ reference, amount }: TreasuryPaymentRequest): Promise<string> {
        await this.prisma.treasuryPayment.createMany({
            data: { reference, amount, executedAt: this.clock.now() },
            skipDuplicates: true,
        })
        const payment = await this.prisma.treasuryPayment.findUniqueOrThrow({
            where: { reference },
        })
        if (!payment.amount.equals(amount)) {
            throw new Error('The payment reference was already used with another amount.')
        }
        return payment.id
    }

    async findPaymentId(reference: string): Promise<string | null> {
        const payment = await this.prisma.treasuryPayment.findUnique({ where: { reference } })
        return payment?.id ?? null
    }
}
