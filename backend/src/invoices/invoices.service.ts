import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import {
    CalendarDate,
    calculateTermDays,
    getValueDate,
    toBusinessDate,
} from '../pricing/business-date'
import { PrismaService } from '../prisma/prisma.service'
import { InvoicePage } from './dto/invoice-page.dto'
import { ListInvoicesQuery } from './dto/list-invoices-query.dto'
import { getIneligibilityReason } from './invoice-eligibility'

const INVOICE_FIELDS = {
    id: true,
    payerId: true,
    amount: true,
    dueDate: true,
    status: true,
    negotiations: {
        where: { reservedAt: { not: null }, releasedAt: null },
        select: { negotiationId: true },
    },
} satisfies Prisma.InvoiceSelect

const toCalendarDate = (date: Date): CalendarDate => date.toISOString().slice(0, 10)

@Injectable()
export class InvoicesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
    ) {}

    async listInvoices(
        supplierId: string,
        { page, pageSize }: ListInvoicesQuery,
    ): Promise<InvoicePage> {
        const [valueDate, rateTiers, total, invoices] = await Promise.all([
            this.getCurrentValueDate(),
            this.prisma.rateTier.findMany(),
            this.prisma.invoice.count({ where: { supplierId } }),
            this.prisma.invoice.findMany({
                where: { supplierId },
                orderBy: { id: 'asc' },
                skip: (page - 1) * pageSize,
                take: pageSize,
                select: INVOICE_FIELDS,
            }),
        ])

        const items = invoices.map(({ negotiations, ...invoice }) => {
            const dueDate = toCalendarDate(invoice.dueDate)
            const termDays = calculateTermDays(valueDate, dueDate)
            const isReserved = negotiations.length > 0
            const ineligibilityReason = getIneligibilityReason(
                { ...invoice, termDays, isReserved },
                rateTiers,
            )
            return {
                ...invoice,
                amount: invoice.amount.toFixed(2),
                dueDate,
                isEligible: ineligibilityReason === null,
                ineligibilityReason,
            }
        })
        return { items, page, pageSize, total }
    }

    private async getCurrentValueDate(): Promise<CalendarDate> {
        const holidays = await this.prisma.holiday.findMany()
        return getValueDate(
            toBusinessDate(this.clock.now()),
            holidays.map(holiday => toCalendarDate(holiday.date)),
        )
    }
}
