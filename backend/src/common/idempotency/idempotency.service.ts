import { HttpStatus, Injectable } from '@nestjs/common'
import { IdempotencyRecord, Prisma } from '@prisma/client'
import { PrismaService, TRANSACTION_LIMITS } from '../../prisma/prisma.service'
import { DomainError } from '../errors/domain-error'
import { ERROR_CATALOG, ErrorCode } from '../errors/error-catalog'
import { IdempotentRequest } from './idempotent.decorator'

const RECORD_LIFETIME_MILLISECONDS = 24 * 60 * 60 * 1000
const LOCK_TIMEOUT_CODE = '55P03'
const MISSING_USER_CODE = '23503'
const INSERT_REJECTIONS: Partial<Record<string, ErrorCode>> = {
    [LOCK_TIMEOUT_CODE]: 'REQUEST_IN_PROGRESS',
    [MISSING_USER_CODE]: 'UNAUTHENTICATED',
}
const STORED_REJECTION_STATUSES: readonly number[] = [
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
]

export type IdempotentOperation<T extends object> = (
    tx: Prisma.TransactionClient,
) => Promise<T | DomainError>

interface StoredOutcome {
    actorId: string
    request: IdempotentRequest
    outcome: object
}

const translateInsertError = (error: unknown): unknown => {
    const isKnownError = error instanceof Prisma.PrismaClientKnownRequestError
    const code = isKnownError ? INSERT_REJECTIONS[String(error.meta?.code)] : undefined
    return code ? new DomainError(code) : error
}

const toRecordKey = (
    actorId: string,
    { key }: IdempotentRequest,
): Prisma.IdempotencyRecordWhereUniqueInput => ({
    actorId_idempotencyKey: { actorId, idempotencyKey: key },
})

const readOutcome = <T extends object>(
    { requestHash, responseStatus, responseBody }: IdempotencyRecord,
    { hash }: IdempotentRequest,
): T | DomainError => {
    if (requestHash !== hash) {
        return new DomainError('IDEMPOTENCY_KEY_REUSED')
    }
    if (STORED_REJECTION_STATUSES.includes(responseStatus ?? 0)) {
        const { code, details } = responseBody as unknown as DomainError
        return new DomainError(code, details)
    }
    return responseBody as T
}

const unwrapOutcome = <T extends object>(outcome: T | DomainError): T => {
    if (outcome instanceof DomainError) {
        throw outcome
    }
    return outcome
}

@Injectable()
export class IdempotencyService {
    constructor(private readonly prisma: PrismaService) {}

    async execute<T extends object>(
        actorId: string,
        request: IdempotentRequest,
        operation: IdempotentOperation<T>,
    ): Promise<T> {
        const outcome = await this.prisma.$transaction(async tx => {
            const isFirstRequest = await this.insertKey(tx, actorId, request)
            if (!isFirstRequest) {
                const record = await tx.idempotencyRecord.findUniqueOrThrow({
                    where: toRecordKey(actorId, request),
                })
                return readOutcome<T>(record, request)
            }
            const newOutcome = await operation(tx)
            await this.storeOutcome(tx, { actorId, request, outcome: newOutcome })
            return newOutcome
        }, TRANSACTION_LIMITS)

        return unwrapOutcome(outcome)
    }

    async findStoredResponse<T extends object>(
        actorId: string,
        request: IdempotentRequest,
    ): Promise<T | null> {
        const record = await this.prisma.idempotencyRecord.findUnique({
            where: toRecordKey(actorId, request),
        })
        return record ? unwrapOutcome(readOutcome<T>(record, request)) : null
    }

    private async insertKey(
        tx: Prisma.TransactionClient,
        actorId: string,
        { key, hash }: IdempotentRequest,
    ): Promise<boolean> {
        const expiresAt = new Date(Date.now() + RECORD_LIFETIME_MILLISECONDS)
        await tx.$executeRaw`SET LOCAL lock_timeout = '2s'`
        const insertedRows = await tx.$executeRaw`
            INSERT INTO idempotency_record (actor_id, idempotency_key, request_hash, expires_at)
            VALUES (${actorId}::uuid, ${key}::uuid, ${hash}, ${expiresAt})
            ON CONFLICT DO NOTHING`.catch((error: unknown) => {
            throw translateInsertError(error)
        })
        await tx.$executeRaw`SET LOCAL lock_timeout = DEFAULT`
        return insertedRows === 1
    }

    private async storeOutcome(
        tx: Prisma.TransactionClient,
        { actorId, request, outcome }: StoredOutcome,
    ): Promise<void> {
        const isRejection = outcome instanceof DomainError
        const responseStatus = isRejection
            ? ERROR_CATALOG[outcome.code].statusCode
            : request.successStatus
        if (isRejection && !STORED_REJECTION_STATUSES.includes(responseStatus)) {
            throw outcome
        }
        const responseBody = isRejection
            ? { code: outcome.code, details: outcome.details }
            : outcome
        await tx.idempotencyRecord.update({
            where: toRecordKey(actorId, request),
            data: { responseStatus, responseBody },
        })
    }
}
