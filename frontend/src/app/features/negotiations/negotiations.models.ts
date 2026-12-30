import { ApiError } from '../../core/api-error'
import { IneligibilityReason } from '../invoices/invoices.models'

export type NegotiationStatus =
    | 'QUOTED'
    | 'CONFIRMED'
    | 'DISBURSING'
    | 'DISBURSED'
    | 'DISBURSEMENT_FAILED'
    | 'CANCELLED'
    | 'CLOSED'
    | 'EXPIRED'

export interface QuotedInvoice {
    invoiceId: string
    amount: string
    termDays: number
    annualRate: string
    discount: string
    fee: string
    net: string
}

export interface Quote {
    id: string
    status: NegotiationStatus
    payerId: string
    valueDate: string
    totalAmount: string
    totalDiscount: string
    totalFee: string
    totalNet: string
    remainingSeconds: number
    invoices: QuotedInvoice[]
}

export type TreasuryEventType =
    | 'PAYMENT_TRANSIENT_ERROR'
    | 'PAYMENT_REJECTED'
    | 'PAYMENT_RESULT_UNKNOWN'
    | 'LOOKUP_PAID'
    | 'LOOKUP_NOT_PAID'
    | 'LOOKUP_UNANSWERED'

export interface TimelineEvent {
    type: NegotiationStatus | TreasuryEventType
    fromStatus: NegotiationStatus | null
    actor: string
    occurredAt: string
}

export interface Negotiation extends Quote {
    supplierId: string
    treasuryPaymentId: string | null
    events: TimelineEvent[]
}

export interface NegotiationSummary {
    id: string
    status: NegotiationStatus
    supplierId: string
    quotedAt: string
    totalAmount: string
    totalNet: string
}

export interface NegotiationPage {
    items: NegotiationSummary[]
    total: number
}

export type NegotiationAction = 'cancel' | 'retry' | 'close'

export interface NegotiationResult {
    id: string
    status: NegotiationStatus
}

export type RejectionReason = IneligibilityReason | 'INVOICE_NOT_FOUND' | 'MIXED_PAYERS'

export interface InvoiceRejection {
    invoiceId: string
    reason: RejectionReason
}

export const getRejections = ({ details }: ApiError): InvoiceRejection[] =>
    details.filter((detail): detail is InvoiceRejection => 'invoiceId' in detail)
