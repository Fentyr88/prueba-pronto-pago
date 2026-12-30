import { ErrorCode } from './error-catalog'
import { FieldErrorDetail, InvoiceErrorDetail } from './error-response.dto'

export type ErrorDetail = FieldErrorDetail | InvoiceErrorDetail

export class DomainError extends Error {
    constructor(
        readonly code: ErrorCode,
        readonly details: readonly ErrorDetail[] = [],
    ) {
        super(code)
        this.name = 'DomainError'
    }
}
