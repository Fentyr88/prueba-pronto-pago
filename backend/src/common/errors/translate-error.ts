import { HttpException, HttpStatus } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { DomainError } from './domain-error'
import type { ErrorCode } from './error-catalog'

const DUPLICATE_CODE = 'P2002'
const UNAVAILABLE_DATABASE_CODES = ['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028']
const LOST_CONNECTION_PATTERN =
    /code: ["`](?:08[0-9A-Z]{3}|57P0[1-3])["`]|Error querying the database: FATAL/i

const CODES_BY_STATUS: Partial<Record<number, ErrorCode>> = {
    [HttpStatus.NOT_FOUND]: 'ROUTE_NOT_FOUND',
    [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
    [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
}

const isConnectionLost = (error: unknown): boolean =>
    (error instanceof Prisma.PrismaClientKnownRequestError ||
        error instanceof Prisma.PrismaClientUnknownRequestError) &&
    LOST_CONNECTION_PATTERN.test(error.message)

const isDatabaseUnavailable = (error: unknown): boolean =>
    isConnectionLost(error) ||
    error instanceof Prisma.PrismaClientInitializationError ||
    (error instanceof Prisma.PrismaClientKnownRequestError &&
        UNAVAILABLE_DATABASE_CODES.includes(error.code))

const isDuplicate = (error: unknown): boolean =>
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === DUPLICATE_CODE

const getHttpStatus = (error: unknown): number | undefined => {
    if (error instanceof HttpException) {
        return error.getStatus()
    }
    const status = error instanceof Error && 'status' in error ? error.status : undefined
    return typeof status === 'number' ? status : undefined
}

const getCodeForStatus = (status: number | undefined): ErrorCode => {
    if (status === undefined || status >= Number(HttpStatus.INTERNAL_SERVER_ERROR)) {
        return 'INTERNAL_ERROR'
    }
    return CODES_BY_STATUS[status] ?? 'VALIDATION_FAILED'
}

export const translateError = (error: unknown): DomainError => {
    if (error instanceof DomainError) {
        return error
    }
    if (isDatabaseUnavailable(error)) {
        return new DomainError('SERVICE_UNAVAILABLE')
    }
    if (isDuplicate(error)) {
        return new DomainError('CONFLICT')
    }
    return new DomainError(getCodeForStatus(getHttpStatus(error)))
}
