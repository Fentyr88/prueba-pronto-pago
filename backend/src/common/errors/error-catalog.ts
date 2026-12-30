import { HttpStatus } from '@nestjs/common'

export const ERROR_CATALOG = {
    VALIDATION_FAILED: {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'The request is not valid.',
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
    PAYLOAD_TOO_LARGE: {
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        message: 'The request body is too large.',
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
} as const

export type ErrorCode = keyof typeof ERROR_CATALOG
