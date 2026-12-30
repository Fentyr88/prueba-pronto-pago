import { Injectable } from '@nestjs/common'
import { Prisma, UserRole } from '@prisma/client'
import { AuthenticatedUser } from '../auth/authenticated-user'
import { ClockService } from '../common/clock/clock.service'
import { DomainError } from '../common/errors/domain-error'
import { PrismaService } from '../prisma/prisma.service'
import { LookupResult, TreasuryCallsService } from '../treasury/treasury-calls.service'
import { NegotiationDetail } from './dto/negotiation-detail.dto'
import { NegotiationPage, NegotiationPageQuery } from './dto/negotiation-page.dto'
import { INVOICES_IN_ORDER, toNegotiationDetail, toNegotiationSummary } from './negotiations.mapper'

export interface PaymentCheck {
    answer: LookupResult['answer']
    cycle: number
}

const filterVisibleTo = ({ role, supplierId }: AuthenticatedUser): { supplierId?: string } =>
    role === UserRole.OPERATOR ? {} : { supplierId: supplierId ?? '' }

@Injectable()
export class NegotiationQueriesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
        private readonly treasuryCalls: TreasuryCallsService,
    ) {}

    async getNegotiation(user: AuthenticatedUser, id: string): Promise<NegotiationDetail> {
        const negotiation = await this.prisma.negotiation.findUnique({
            where: { id, ...filterVisibleTo(user) },
            include: { ...INVOICES_IN_ORDER, events: { orderBy: { id: 'asc' } } },
        })
        if (!negotiation) {
            throw new DomainError('NEGOTIATION_NOT_FOUND')
        }
        return toNegotiationDetail(negotiation, this.clock.now())
    }

    async listNegotiations(
        user: AuthenticatedUser,
        { page, pageSize, status }: NegotiationPageQuery,
    ): Promise<NegotiationPage> {
        const where: Prisma.NegotiationWhereInput = { ...filterVisibleTo(user), status }
        const [total, negotiations] = await Promise.all([
            this.prisma.negotiation.count({ where }),
            this.prisma.negotiation.findMany({
                where,
                orderBy: [{ quotedAt: 'desc' }, { id: 'desc' }],
                skip: (page - 1) * pageSize,
                take: pageSize,
            }),
        ])
        return { items: negotiations.map(toNegotiationSummary), page, pageSize, total }
    }

    async checkPayment(id: string): Promise<PaymentCheck> {
        const negotiation = await this.prisma.negotiation.findUnique({
            where: { id },
            select: {
                paymentReference: true,
                attempts: { select: { cycle: true }, orderBy: { cycle: 'desc' }, take: 1 },
            },
        })
        if (!negotiation) {
            throw new DomainError('NEGOTIATION_NOT_FOUND')
        }
        const { answer } = await this.treasuryCalls.lookUpPayment({
            negotiationId: id,
            reference: negotiation.paymentReference,
        })
        return { answer, cycle: negotiation.attempts[0]?.cycle ?? 0 }
    }
}
