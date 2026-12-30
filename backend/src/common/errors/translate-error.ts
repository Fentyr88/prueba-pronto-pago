import { HttpException, HttpStatus } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { DomainError } from './domain-error'

const DUPLICATE_CODE = 'P2002'
const UNAVAILABLE_DATABASE_CODES = ['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028']

const isDatabaseUnavailable = (error: unknown): boolean =>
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

const isClientError = (status: number | undefined): boolean =>
    status !== undefined &&
    status >= Number(HttpStatus.BAD_REQUEST) &&
    status < Number(HttpStatus.INTERNAL_SERVER_ERROR)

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
    const status = getHttpStatus(error)
    if (status === Number(HttpStatus.NOT_FOUND)) {
        return new DomainError('ROUTE_NOT_FOUND')
    }
    if (status === Number(HttpStatus.PAYLOAD_TOO_LARGE)) {
        return new DomainError('PAYLOAD_TOO_LARGE')
    }
    return new DomainError(isClientError(status) ? 'VALIDATION_FAILED' : 'INTERNAL_ERROR')
}
