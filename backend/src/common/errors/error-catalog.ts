import { HttpStatus } from '@nestjs/common'

export const ERROR_CATALOG = {
    VALIDATION_FAILED: {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'The request is not valid.',
    },
    IDEMPOTENCY_KEY_REQUIRED: {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'The Idempotency-Key header is required.',
    },
    UNAUTHENTICATED: {
        statusCode: HttpStatus.UNAUTHORIZED,
        message: 'A valid access token is required.',
    },
    INVALID_CREDENTIALS: {
        statusCode: HttpStatus.UNAUTHORIZED,
        message: 'The email or the password is not correct.',
    },
    FORBIDDEN: {
        statusCode: HttpStatus.FORBIDDEN,
        message: 'Your role cannot use this route.',
    },
    NEGOTIATION_NOT_FOUND: {
        statusCode: HttpStatus.NOT_FOUND,
        message: 'The negotiation does not exist.',
    },
    CREDIT_LINE_NOT_FOUND: {
        statusCode: HttpStatus.NOT_FOUND,
        message: 'The credit line does not exist.',
    },
    ROUTE_NOT_FOUND: {
        statusCode: HttpStatus.NOT_FOUND,
        message: 'The route does not exist.',
    },
    CONFLICT: {
        statusCode: HttpStatus.CONFLICT,
        message: 'The request conflicts with existing data.',
    },
    INSUFFICIENT_CREDIT: {
        statusCode: HttpStatus.CONFLICT,
        message: 'The payer does not have enough available credit.',
    },
    QUOTE_EXPIRED: {
        statusCode: HttpStatus.CONFLICT,
        message: 'The quote has expired. Create a new one.',
    },
    NEGOTIATION_NOT_CONFIRMABLE: {
        statusCode: HttpStatus.CONFLICT,
        message: 'Only a quoted negotiation can be confirmed.',
    },
    NEGOTIATION_NOT_CANCELLABLE: {
        statusCode: HttpStatus.CONFLICT,
        message: 'Only a confirmed negotiation can be cancelled.',
    },
    NEGOTIATION_NOT_RETRYABLE: {
        statusCode: HttpStatus.CONFLICT,
        message: 'Only a negotiation with a failed disbursement can be retried.',
    },
    NEGOTIATION_NOT_CLOSABLE: {
        statusCode: HttpStatus.CONFLICT,
        message: 'Only a negotiation with a failed disbursement can be closed.',
    },
    PAYMENT_ALREADY_EXECUTED: {
        statusCode: HttpStatus.CONFLICT,
        message: 'The payment was already executed. Retry the disbursement to complete it.',
    },
    REQUEST_IN_PROGRESS: {
        statusCode: HttpStatus.CONFLICT,
        message: 'An identical request is still in progress.',
    },
    PAYLOAD_TOO_LARGE: {
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        message: 'The request body is too large.',
    },
    INVOICES_NOT_ELIGIBLE: {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        message: 'Some invoices cannot be negotiated.',
    },
    IDEMPOTENCY_KEY_REUSED: {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        message: 'The idempotency key was already used for another request.',
    },
    TOO_MANY_REQUESTS: {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: 'Too many requests. Try again later.',
    },
    INTERNAL_ERROR: {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'An unexpected error happened.',
    },
    SERVICE_UNAVAILABLE: {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'The service is temporarily unavailable. Try again later.',
    },
    TREASURY_STATUS_UNKNOWN: {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'The treasury did not confirm the state of the payment. Try again later.',
    },
} as const

export type ErrorCode = keyof typeof ERROR_CATALOG
