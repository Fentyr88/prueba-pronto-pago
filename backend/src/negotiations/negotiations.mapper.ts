import {
    Negotiation,
    NegotiationEvent,
    NegotiationInvoice,
    NegotiationStatus,
    Prisma,
} from '@prisma/client'
import { getCorrelationId } from '../common/correlation/correlation-context'
import { toCalendarDate } from '../pricing/business-date'
import { NegotiationDetail } from './dto/negotiation-detail.dto'
import { NegotiationSummary } from './dto/negotiation-page.dto'
import { QuoteResponse } from './dto/quote-response.dto'

export const SYSTEM_ACTOR = 'SYSTEM'

export const INVOICES_IN_ORDER = {
    invoices: { orderBy: { invoiceId: 'asc' } },
} satisfies Prisma.NegotiationInclude

export type StoredQuote = Negotiation & { invoices: NegotiationInvoice[] }

export interface StatusChange {
    from?: NegotiationStatus
    to: NegotiationStatus
    actor: string
    occurredAt: Date
}

const getRemainingSeconds = ({ status, expiresAt }: Negotiation, now: Date): number =>
    status === NegotiationStatus.QUOTED
        ? Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000))
        : 0

export const toNegotiationSummary = (negotiation: Negotiation): NegotiationSummary => ({
    id: negotiation.id,
    status: negotiation.status,
    supplierId: negotiation.supplierId,
    payerId: negotiation.payerId,
    valueDate: toCalendarDate(negotiation.valueDate),
    quotedAt: negotiation.quotedAt.toISOString(),
    expiresAt: negotiation.expiresAt.toISOString(),
    totalAmount: negotiation.totalAmount.toFixed(2),
    totalDiscount: negotiation.totalDiscount.toFixed(2),
    totalFee: negotiation.totalFee.toFixed(2),
    totalNet: negotiation.totalNet.toFixed(2),
})

export const toQuoteResponse = (quote: StoredQuote, now: Date): QuoteResponse => ({
    ...toNegotiationSummary(quote),
    remainingSeconds: getRemainingSeconds(quote, now),
    invoices: quote.invoices.map(invoice => ({
        invoiceId: invoice.invoiceId,
        amount: invoice.amount.toFixed(2),
        termDays: invoice.termDays,
        annualRate: invoice.annualRate.toFixed(4),
        discount: invoice.discount.toFixed(2),
        fee: invoice.fee.toFixed(2),
        net: invoice.net.toFixed(2),
    })),
})

export const toNegotiationDetail = (
    negotiation: StoredQuote & { events: NegotiationEvent[] },
    now: Date,
): NegotiationDetail => ({
    ...toQuoteResponse(negotiation, now),
    treasuryPaymentId: negotiation.treasuryPaymentId,
    events: negotiation.events.map(event => ({
        type: event.type,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        actor: event.actor,
        correlationId: event.correlationId,
        occurredAt: event.occurredAt.toISOString(),
    })),
})

export const toStatusEvent = ({
    from,
    to,
    actor,
    occurredAt,
}: StatusChange): Prisma.NegotiationEventCreateWithoutNegotiationInput => ({
    type: to,
    fromStatus: from,
    toStatus: to,
    actor,
    correlationId: getCorrelationId() ?? '',
    occurredAt,
})
