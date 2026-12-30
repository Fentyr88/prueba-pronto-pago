import { INELIGIBILITY_MESSAGES } from '../invoices/ineligibility-messages'
import { RejectionReason } from './negotiations.models'

export const REJECTION_MESSAGES: Record<RejectionReason, string> = {
    ...INELIGIBILITY_MESSAGES,
    INVOICE_NOT_FOUND: 'No existe',
    MIXED_PAYERS: 'Todas las facturas deben ser del mismo pagador',
}
