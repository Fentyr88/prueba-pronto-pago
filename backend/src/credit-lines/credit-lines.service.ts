import { Injectable } from '@nestjs/common'
import { AuthenticatedUser } from '../auth/authenticated-user'
import { DomainError } from '../common/errors/domain-error'
import { PrismaService } from '../prisma/prisma.service'
import { CreditLineResponse } from './dto/credit-line-response.dto'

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
}
