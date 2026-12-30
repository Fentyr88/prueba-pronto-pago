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

export interface ConfirmedNegotiation {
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
