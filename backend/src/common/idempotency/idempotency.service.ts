import { HttpStatus, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../prisma/prisma.service'
import { DomainError } from '../errors/domain-error'
import { ERROR_CATALOG } from '../errors/error-catalog'
import { IdempotentRequest } from './idempotent.decorator'

const TRANSACTION_LIMITS = { maxWait: 2_000, timeout: 5_000 }
const RECORD_LIFETIME_MILLISECONDS = 24 * 60 * 60 * 1000
const LOCK_TIMEOUT_CODE = '55P03'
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

const isLockTimeout = (error: unknown): boolean =>
    error instanceof Prisma.PrismaClientKnownRequestError && error.meta?.code === LOCK_TIMEOUT_CODE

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
                return this.readOutcome<T>(tx, actorId, request)
            }
            const newOutcome = await operation(tx)
            await this.storeOutcome(tx, { actorId, request, outcome: newOutcome })
            return newOutcome
        }, TRANSACTION_LIMITS)

        if (outcome instanceof DomainError) {
            throw outcome
        }
        return outcome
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
            throw isLockTimeout(error) ? new DomainError('REQUEST_IN_PROGRESS') : error
        })
        await tx.$executeRaw`SET LOCAL lock_timeout = DEFAULT`
        return insertedRows === 1
    }

    private async readOutcome<T extends object>(
        tx: Prisma.TransactionClient,
        actorId: string,
        { key, hash }: IdempotentRequest,
    ): Promise<T | DomainError> {
        const record = await tx.idempotencyRecord.findUniqueOrThrow({
            where: { actorId_idempotencyKey: { actorId, idempotencyKey: key } },
        })
        if (record.requestHash !== hash) {
            return new DomainError('IDEMPOTENCY_KEY_REUSED')
        }
        if (STORED_REJECTION_STATUSES.includes(record.responseStatus ?? 0)) {
            const { code, details } = record.responseBody as unknown as DomainError
            return new DomainError(code, details)
        }
        return record.responseBody as T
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
            where: { actorId_idempotencyKey: { actorId, idempotencyKey: request.key } },
            data: { responseStatus, responseBody },
        })
    }
}
