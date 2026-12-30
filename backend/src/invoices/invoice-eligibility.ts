import { InvoiceStatus, Prisma } from '@prisma/client'
import { calculateInvoicePricing } from '../pricing/invoice-pricing'
import { findAnnualRate, RateTier } from '../pricing/rate-tier'

const MINIMUM_AMOUNT = new Prisma.Decimal('100.00')
const MIN_TERM_DAYS = 10
const MAX_TERM_DAYS = 120

export const INELIGIBILITY_REASONS = [
    'INVOICE_BLOCKED',
    'INVOICE_ALREADY_NEGOTIATED',
    'INVOICE_IN_ACTIVE_NEGOTIATION',
    'AMOUNT_BELOW_MINIMUM',
    'TERM_TOO_SHORT',
    'TERM_TOO_LONG',
    'NET_NOT_POSITIVE',
] as const

export type IneligibilityReason = (typeof INELIGIBILITY_REASONS)[number]

export interface EligibilityInput {
    status: InvoiceStatus
    isReserved: boolean
    amount: Prisma.Decimal
    termDays: number
}

const isNetPositive = (
    { amount, termDays }: EligibilityInput,
    rateTiers: readonly RateTier[],
): boolean => {
    const annualRate = findAnnualRate(termDays, rateTiers)
    if (!annualRate) {
        throw new Error(`There is no annual rate for a term of ${termDays} days.`)
    }
    return calculateInvoicePricing({ amount, termDays, annualRate }).net.greaterThan(0)
}

export const getIneligibilityReason = (
    invoice: EligibilityInput,
    rateTiers: readonly RateTier[],
): IneligibilityReason | null => {
    if (invoice.status === InvoiceStatus.BLOCKED) {
        return 'INVOICE_BLOCKED'
    }
    if (invoice.status === InvoiceStatus.NEGOTIATED) {
        return 'INVOICE_ALREADY_NEGOTIATED'
    }
    if (invoice.isReserved) {
        return 'INVOICE_IN_ACTIVE_NEGOTIATION'
    }
    if (invoice.amount.lessThan(MINIMUM_AMOUNT)) {
        return 'AMOUNT_BELOW_MINIMUM'
    }
    if (invoice.termDays < MIN_TERM_DAYS) {
        return 'TERM_TOO_SHORT'
    }
    if (invoice.termDays > MAX_TERM_DAYS) {
        return 'TERM_TOO_LONG'
    }
    return isNetPositive(invoice, rateTiers) ? null : 'NET_NOT_POSITIVE'
}
