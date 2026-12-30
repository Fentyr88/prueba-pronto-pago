import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import {
    CalendarDate,
    calculateTermDays,
    getValueDate,
    toBusinessDate,
} from '../pricing/business-date'
import { InvoicePricing } from '../pricing/invoice-pricing'
import { PrismaService } from '../prisma/prisma.service'
import { InvoicePage } from './dto/invoice-page.dto'
import { ListInvoicesQuery } from './dto/list-invoices-query.dto'
import {
    EligibilityInput,
    getIneligibilityReason,
    IneligibilityReason,
    priceInvoice,
} from './invoice-eligibility'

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

type SelectedInvoice = Prisma.InvoiceGetPayload<{ select: typeof INVOICE_FIELDS }>

export interface EligibleInvoice {
    invoiceId: string
    payerId: string
    pricing: InvoicePricing
}

export interface RejectedInvoice {
    invoiceId: string
    reason: IneligibilityReason | 'INVOICE_NOT_FOUND'
}

export interface InvoiceBatch {
    supplierId: string
    invoiceIds: readonly string[]
    evaluatedAt: Date
}

export interface EvaluatedBatch {
    valueDate: CalendarDate
    invoices: (EligibleInvoice | RejectedInvoice)[]
}

const toCalendarDate = (date: Date): CalendarDate => date.toISOString().slice(0, 10)

const toEligibilityInput = (
    { status, amount, dueDate, negotiations }: SelectedInvoice,
    valueDate: CalendarDate,
): EligibilityInput => ({
    status,
    amount,
    termDays: calculateTermDays(valueDate, toCalendarDate(dueDate)),
    isReserved: negotiations.length > 0,
})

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
            this.findValueDate(this.prisma, this.clock.now()),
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

        const items = invoices.map(invoice => {
            const ineligibilityReason = getIneligibilityReason(
                toEligibilityInput(invoice, valueDate),
                rateTiers,
            )
            return {
                id: invoice.id,
                payerId: invoice.payerId,
                amount: invoice.amount.toFixed(2),
                dueDate: toCalendarDate(invoice.dueDate),
                status: invoice.status,
                isEligible: ineligibilityReason === null,
                ineligibilityReason,
            }
        })
        return { items, page, pageSize, total }
    }

    async evaluateBatch(
        tx: Prisma.TransactionClient,
        { supplierId, invoiceIds, evaluatedAt }: InvoiceBatch,
    ): Promise<EvaluatedBatch> {
        const valueDate = await this.findValueDate(tx, evaluatedAt)
        const rateTiers = await tx.rateTier.findMany()
        const foundInvoices = await tx.invoice.findMany({
            where: { supplierId, id: { in: [...invoiceIds] } },
            select: INVOICE_FIELDS,
        })
        const invoicesById = new Map(foundInvoices.map(invoice => [invoice.id, invoice]))

        const invoices = invoiceIds.map(invoiceId => {
            const invoice = invoicesById.get(invoiceId)
            if (!invoice) {
                return { invoiceId, reason: 'INVOICE_NOT_FOUND' as const }
            }
            const input = toEligibilityInput(invoice, valueDate)
            const reason = getIneligibilityReason(input, rateTiers)
            return reason
                ? { invoiceId, reason }
                : { invoiceId, payerId: invoice.payerId, pricing: priceInvoice(input, rateTiers) }
        })
        return { valueDate, invoices }
    }

    private async findValueDate(
        client: Prisma.TransactionClient,
        instant: Date,
    ): Promise<CalendarDate> {
        const holidays = await client.holiday.findMany()
        return getValueDate(
            toBusinessDate(instant),
            holidays.map(holiday => toCalendarDate(holiday.date)),
        )
    }
}
