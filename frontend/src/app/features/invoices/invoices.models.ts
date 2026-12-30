export type IneligibilityReason =
    | 'INVOICE_BLOCKED'
    | 'INVOICE_ALREADY_NEGOTIATED'
    | 'INVOICE_IN_ACTIVE_NEGOTIATION'
    | 'AMOUNT_BELOW_MINIMUM'
    | 'TERM_TOO_SHORT'
    | 'TERM_TOO_LONG'
    | 'NET_NOT_POSITIVE'

export interface Invoice {
    id: string
    payerId: string
    amount: string
    dueDate: string
    ineligibilityReason: IneligibilityReason | null
    isEligible: boolean
}

export interface InvoicePage {
    items: Invoice[]
    page: number
    pageSize: number
    total: number
}

export interface CreditLine {
    payerId: string
    limitAmount: string
    reservedAmount: string
    usedAmount: string
    availableAmount: string
}
