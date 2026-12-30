import { HttpStatus } from '@nestjs/common'

export const ERROR_CATALOG = {
    VALIDATION_FAILED: {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'The request is not valid.',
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
