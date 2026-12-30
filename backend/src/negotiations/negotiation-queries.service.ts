import { Injectable } from '@nestjs/common'
import { ClockService } from '../common/clock/clock.service'
import { DomainError } from '../common/errors/domain-error'
import { PageQuery } from '../common/http/page-query.dto'
import { PrismaService } from '../prisma/prisma.service'
import { NegotiationDetail } from './dto/negotiation-detail.dto'
import { NegotiationPage } from './dto/negotiation-page.dto'
import { INVOICES_IN_ORDER, toNegotiationDetail, toNegotiationSummary } from './negotiations.mapper'

@Injectable()
export class NegotiationQueriesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
    ) {}

    async getNegotiation(supplierId: string, id: string): Promise<NegotiationDetail> {
        const negotiation = await this.prisma.negotiation.findUnique({
            where: { id, supplierId },
            include: { ...INVOICES_IN_ORDER, events: { orderBy: { id: 'asc' } } },
        })
        if (!negotiation) {
            throw new DomainError('NEGOTIATION_NOT_FOUND')
        }
        return toNegotiationDetail(negotiation, this.clock.now())
    }

    async listNegotiations(
        supplierId: string,
        { page, pageSize }: PageQuery,
    ): Promise<NegotiationPage> {
        const [total, negotiations] = await Promise.all([
            this.prisma.negotiation.count({ where: { supplierId } }),
            this.prisma.negotiation.findMany({
                where: { supplierId },
                orderBy: [{ quotedAt: 'desc' }, { id: 'desc' }],
                skip: (page - 1) * pageSize,
                take: pageSize,
            }),
        ])
        return { items: negotiations.map(toNegotiationSummary), page, pageSize, total }
    }
}
