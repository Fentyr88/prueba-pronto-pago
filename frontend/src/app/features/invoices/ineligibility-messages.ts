import { IneligibilityReason } from './invoices.models'

export const INELIGIBILITY_MESSAGES: Record<IneligibilityReason, string> = {
    INVOICE_BLOCKED: 'Bloqueada',
    INVOICE_ALREADY_NEGOTIATED: 'Ya fue negociada',
    INVOICE_IN_ACTIVE_NEGOTIATION: 'En una negociación activa',
    AMOUNT_BELOW_MINIMUM: 'Vale menos de USD 100,00',
    TERM_TOO_SHORT: 'Plazo menor a 10 días',
    TERM_TOO_LONG: 'Plazo mayor a 120 días',
    NET_NOT_POSITIVE: 'El neto no es mayor que 0',
}
