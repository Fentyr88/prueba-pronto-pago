import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import { PageQuery } from '../common/http/page-query.dto'
import {
    CalendarDate,
    calculateTermDays,
    getValueDate,
    toBusinessDate,
    toCalendarDate,
} from '../pricing/business-date'
import { InvoicePricing } from '../pricing/invoice-pricing'
import { RateTier } from '../pricing/rate-tier'
import { PrismaService } from '../prisma/prisma.service'
import { InvoicePage } from './dto/invoice-page.dto'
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

export type EvaluatedInvoice = EligibleInvoice | RejectedInvoice

export interface EvaluatedBatch {
    valueDate: CalendarDate
    invoices: EvaluatedInvoice[]
}

export interface QuotedBatch {
    supplierId: string
    valueDate: Date
    invoices: readonly { invoiceId: string; termDays: number; annualRate: Prisma.Decimal }[]
}

interface EvaluationTerms {
    supplierId: string
    valueDate: CalendarDate
    rateTiers: readonly RateTier[]
}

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

    async listInvoices(supplierId: string, { page, pageSize }: PageQuery): Promise<InvoicePage> {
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
        const invoices = await this.evaluateInvoices(tx, invoiceIds, {
            supplierId,
            valueDate,
            rateTiers,
        })
        return { valueDate, invoices }
    }

    async lockAndRevalidateBatch(
        tx: Prisma.TransactionClient,
        { supplierId, valueDate, invoices }: QuotedBatch,
    ): Promise<EvaluatedInvoice[]> {
        const invoiceIds = invoices.map(invoice => invoice.invoiceId)
        await this.lockInvoices(tx, invoiceIds)
        return this.evaluateInvoices(tx, invoiceIds, {
            supplierId,
            valueDate: toCalendarDate(valueDate),
            rateTiers: invoices.map(({ termDays, annualRate }) => ({
                minTermDays: termDays,
                maxTermDays: termDays,
                annualRate,
            })),
        })
    }

    async lockInvoices(tx: Prisma.TransactionClient, invoiceIds: readonly string[]): Promise<void> {
        await tx.$queryRaw`
            SELECT id FROM invoice WHERE id IN (${Prisma.join(invoiceIds)})
            ORDER BY id FOR NO KEY UPDATE`
    }

    private async evaluateInvoices(
        tx: Prisma.TransactionClient,
        invoiceIds: readonly string[],
        { supplierId, valueDate, rateTiers }: EvaluationTerms,
    ): Promise<EvaluatedInvoice[]> {
        const foundInvoices = await tx.invoice.findMany({
            where: { supplierId, id: { in: [...invoiceIds] } },
            select: INVOICE_FIELDS,
        })
        const invoicesById = new Map(foundInvoices.map(invoice => [invoice.id, invoice]))

        return invoiceIds.map(invoiceId => {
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
