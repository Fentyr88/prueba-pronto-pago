import { Injectable } from '@nestjs/common'
import { CreditMovementType, Prisma } from '@prisma/client'
import { AuthenticatedUser } from '../auth/authenticated-user'
import { getCorrelationId } from '../common/correlation/correlation-context'
import { DomainError } from '../common/errors/domain-error'
import { PrismaService } from '../prisma/prisma.service'
import { CreditLineResponse } from './dto/credit-line-response.dto'

export interface CreditChange {
    payerId: string
    negotiationId: string
    amount: Prisma.Decimal
    actor: string
    occurredAt: Date
}

interface BalancesAfter {
    reservedAfter: Prisma.Decimal
    usedAfter: Prisma.Decimal
}

@Injectable()
export class CreditLinesService {
    constructor(private readonly prisma: PrismaService) {}

    async getCreditLine(
        payerId: string,
        { supplierId }: AuthenticatedUser,
    ): Promise<CreditLineResponse> {
        const visibleToUser =
            supplierId === null ? {} : { payer: { invoices: { some: { supplierId } } } }
        const creditLine = await this.prisma.creditLine.findFirst({
            where: { payerId, ...visibleToUser },
        })
        if (!creditLine) {
            throw new DomainError('CREDIT_LINE_NOT_FOUND')
        }

        const { limitAmount, reservedAmount, usedAmount } = creditLine
        return {
            payerId,
            limitAmount: limitAmount.toFixed(2),
            reservedAmount: reservedAmount.toFixed(2),
            usedAmount: usedAmount.toFixed(2),
            availableAmount: limitAmount.minus(reservedAmount).minus(usedAmount).toFixed(2),
        }
    }

    async reserve(tx: Prisma.TransactionClient, change: CreditChange): Promise<boolean> {
        const { payerId, amount } = change
        const [balances] = await tx.$queryRaw<BalancesAfter[]>`
            UPDATE credit_line SET reserved_amount = reserved_amount + ${amount}
            WHERE payer_id = ${payerId}
                AND limit_amount - reserved_amount - used_amount >= ${amount}
            RETURNING reserved_amount AS "reservedAfter", used_amount AS "usedAfter"`
        if (!balances) {
            return false
        }

        await this.recordMovement(tx, CreditMovementType.RESERVE, { ...change, ...balances })
        return true
    }

    async release(tx: Prisma.TransactionClient, change: CreditChange): Promise<void> {
        await this.takeFromReserved(tx, CreditMovementType.RELEASE, change)
    }

    async use(tx: Prisma.TransactionClient, change: CreditChange): Promise<void> {
        await this.takeFromReserved(tx, CreditMovementType.USE, change)
    }

    private async takeFromReserved(
        tx: Prisma.TransactionClient,
        type: CreditMovementType,
        change: CreditChange,
    ): Promise<void> {
        const { payerId, amount } = change
        const usedIncrement = type === CreditMovementType.USE ? amount : 0
        const { reservedAmount, usedAmount } = await tx.creditLine.update({
            where: { payerId },
            data: {
                reservedAmount: { decrement: amount },
                usedAmount: { increment: usedIncrement },
            },
        })
        await this.recordMovement(tx, type, {
            ...change,
            reservedAfter: reservedAmount,
            usedAfter: usedAmount,
        })
    }

    private async recordMovement(
        tx: Prisma.TransactionClient,
        type: CreditMovementType,
        movement: CreditChange & BalancesAfter,
    ): Promise<void> {
        await tx.creditMovement.create({
            data: { ...movement, type, correlationId: getCorrelationId() ?? '' },
        })
    }
}
