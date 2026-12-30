import { HttpErrorResponse } from '@angular/common/http'
import { TimeoutError } from 'rxjs'

interface FieldErrorDetail {
    field: string
    messages: string[]
}

interface InvoiceErrorDetail {
    invoiceId: string
    reason: string
}

export interface ApiError {
    code: string
    message: string
    details: (FieldErrorDetail | InvoiceErrorDetail)[]
    correlationId: string | null
}

const MESSAGES: Partial<Record<string, string>> = {
    INVALID_CREDENTIALS: 'El correo o la contraseña no son correctos.',
    TOO_MANY_REQUESTS: 'Demasiados intentos. Espera un minuto y vuelve a intentar.',
    NETWORK_ERROR: 'No hay conexión con el servicio. Revisa tu red y vuelve a intentar.',
    SERVICE_UNAVAILABLE: 'El servicio no está disponible. Vuelve a intentar en unos segundos.',
    REQUEST_IN_PROGRESS: 'La solicitud sigue en proceso. Espera unos segundos.',
    INVOICES_NOT_ELIGIBLE: 'Estas facturas no se pueden negociar:',
    INSUFFICIENT_CREDIT: 'El cupo disponible no alcanza para estas facturas.',
    QUOTE_EXPIRED: 'La cotización venció.',
    NEGOTIATION_NOT_CONFIRMABLE: 'La cotización ya no se puede confirmar.',
    NEGOTIATION_NOT_FOUND: 'No encontramos esta cotización.',
    VALIDATION_FAILED: 'Hay datos que no son válidos. Revísalos y vuelve a intentar.',
}
const DEFAULT_MESSAGE = 'Ocurrió un error inesperado. Vuelve a intentar.'

const UNRESOLVED_CODES = [
    'UNKNOWN_RESULT',
    'NETWORK_ERROR',
    'UNEXPECTED_ERROR',
    'INTERNAL_ERROR',
    'SERVICE_UNAVAILABLE',
    'TOO_MANY_REQUESTS',
    'REQUEST_IN_PROGRESS',
    'UNAUTHENTICATED',
]

const isApiError = (body: unknown): body is ApiError =>
    typeof body === 'object' && body !== null && 'code' in body

const createClientError = (code: string): ApiError => ({
    code,
    message: '',
    details: [],
    correlationId: null,
})

export const UNKNOWN_RESULT = createClientError('UNKNOWN_RESULT')

export const isUnresolved = ({ code }: ApiError): boolean => UNRESOLVED_CODES.includes(code)

export const isNetworkFailure = (error: unknown): boolean =>
    error instanceof TimeoutError || (error instanceof HttpErrorResponse && error.status === 0)

export const toApiError = (error: unknown): ApiError => {
    if (isNetworkFailure(error)) {
        return createClientError('NETWORK_ERROR')
    }
    return error instanceof HttpErrorResponse && isApiError(error.error)
        ? error.error
        : createClientError('UNEXPECTED_ERROR')
}

export const getErrorMessage = ({ code }: ApiError): string => MESSAGES[code] ?? DEFAULT_MESSAGE
