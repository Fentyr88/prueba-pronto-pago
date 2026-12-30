import { randomUUID } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import request, { Response } from 'supertest'
import { seedDatabase } from '../prisma/seed-database'
import { DomainError } from '../src/common/errors/domain-error'
import { IdempotencyCleanupService } from '../src/common/idempotency/idempotency-cleanup.service'
import type { IdempotentOperation } from '../src/common/idempotency/idempotency.service'
import {
    createProbeSupplier,
    IdempotencyProbeController,
} from './setup/idempotency-probe.controller'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase } from './setup/test-database'
import { signSupplierToken } from './setup/test-tokens'

const ONE_MINUTE = 60_000
const ONE_DAY = 24 * 60 * ONE_MINUTE
const INVOICE_IDS = ['INV-001', 'INV-002']

interface ProbeRequest {
    key?: string
    route?: string
    invoiceIds?: string[]
    email?: string
}

describe('idempotent writes', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication
    let userIds: Map<string, string>

    const send = ({
        key,
        route = 'first',
        invoiceIds = INVOICE_IDS,
        email = 'proveedor1@demo.test',
    }: ProbeRequest): Promise<Response> => {
        const pendingRequest = request(app.getHttpServer())
            .post(`/api/idempotency-probe/${route}`)
            .set('Authorization', `Bearer ${signSupplierToken({ subject: userIds.get(email) })}`)
        return Promise.resolve(
            (key === undefined ? pendingRequest : pendingRequest.set('Idempotency-Key', key)).send({
                invoiceIds,
            }),
        )
    }

    const useOperation = (operation: IdempotentOperation<object>): void => {
        app.get(IdempotencyProbeController).operation = operation
    }

    const countStored = async (): Promise<{ effects: number; keys: number }> => ({
        effects: await prisma.supplier.count({ where: { id: { startsWith: 'T-' } } }),
        keys: await prisma.idempotencyRecord.count(),
    })

    beforeAll(async () => {
        app = await createTestApplication({ controllers: [IdempotencyProbeController] })
    })

    beforeEach(async () => {
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
        const users = await prisma.userAccount.findMany()
        userIds = new Map(users.map(user => [user.email, user.id]))
        useOperation(createProbeSupplier)
    })

    afterAll(async () => {
        await app.close()
        await prisma.$disconnect()
    })

    it.each([
        ['isMissing', undefined, 'IDEMPOTENCY_KEY_REQUIRED', []],
        ['isNotAUuid', 'not-a-uuid', 'VALIDATION_FAILED', ['Idempotency-Key']],
    ])('write_whenKey_%s_isRejected', async (_scenario, key, expectedCode, expectedFields) => {
        const response = await send({ key })

        const { code, details } = response.body as { code: string; details: { field: string }[] }
        expect(response.status).toBe(400)
        expect(code).toBe(expectedCode)
        expect(details.map(detail => detail.field)).toEqual(expectedFields)
        expect(await countStored()).toEqual({ effects: 0, keys: 0 })
    })

    it('write_whenRepeatedInSequenceOrInParallel_runsOncePerKey', async () => {
        const [sequentialKey, parallelKey] = [randomUUID(), randomUUID()]

        const sequential = [
            await send({ key: sequentialKey }),
            await send({ key: sequentialKey, invoiceIds: INVOICE_IDS.toReversed() }),
        ]
        const parallel = await Promise.all(
            Array.from({ length: 20 }, () => send({ key: parallelKey })),
        )

        for (const responses of [sequential, parallel]) {
            expect(new Set(responses.map(response => response.status))).toEqual(new Set([201]))
            expect(new Set(responses.map(response => response.text)).size).toBe(1)
        }
        expect(await countStored()).toEqual({ effects: 2, keys: 2 })
    })

    it('write_whenKeyIsReusedForSomethingElse_isRejectedWithoutEffects', async () => {
        const key = randomUUID()
        await send({ key })

        const responses = [
            await send({ key, invoiceIds: ['INV-003'] }),
            await send({ key, route: 'second' }),
        ]

        expect(responses.map(response => response.status)).toEqual([422, 422])
        for (const response of responses) {
            expect(response.body).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
        }
        expect(await countStored()).toEqual({ effects: 1, keys: 1 })
    })

    it('write_whenTwoUsersSendTheSameKey_keepsThemApart', async () => {
        const key = randomUUID()

        const first = await send({ key })
        const second = await send({ key, email: 'proveedor2@demo.test' })

        expect([first.status, second.status]).toEqual([201, 201])
        expect(second.text).not.toBe(first.text)
        expect(await countStored()).toEqual({ effects: 2, keys: 2 })
    })

    it('write_whenBusinessRejects_repeatsTheRejection', async () => {
        const key = randomUUID()
        const details = [{ invoiceId: 'INV-001', reason: 'PROBE', message: 'Probe' }]
        useOperation(() => Promise.resolve(new DomainError('CONFLICT', details)))
        const first = await send({ key })
        useOperation(createProbeSupplier)

        const second = await send({ key })

        const rejection = { statusCode: 409, code: 'CONFLICT', details }
        expect([first.status, second.status]).toEqual([409, 409])
        expect(first.body).toMatchObject(rejection)
        expect(second.body).toMatchObject(rejection)
        expect(await countStored()).toEqual({ effects: 0, keys: 1 })
    })

    it.each<[string, number, () => DomainError]>([
        ['isNotFound', 404, () => new DomainError('CREDIT_LINE_NOT_FOUND')],
        [
            'failsUnexpectedly',
            500,
            () => {
                throw new Error('probe failure')
            },
        ],
    ])('write_when_%s_leavesNothingAndCanBeRetried', async (_scenario, status, fail) => {
        const key = randomUUID()
        useOperation(async tx => {
            await createProbeSupplier(tx)
            return fail()
        })

        const failed = await send({ key })
        const storedAfterFailure = await countStored()
        useOperation(createProbeSupplier)
        const retried = await send({ key })

        expect(failed.status).toBe(status)
        expect(storedAfterFailure).toEqual({ effects: 0, keys: 0 })
        expect(retried.status).toBe(201)
        expect(await countStored()).toEqual({ effects: 1, keys: 1 })
    })

    it('write_whenTheFirstRequestTakesTooLong_isReportedInProgress', async () => {
        const key = randomUUID()
        const progress = new EventEmitter()
        const started = once(progress, 'started')
        useOperation(async tx => {
            progress.emit('started')
            await once(progress, 'released')
            return createProbeSupplier(tx)
        })
        const slowRequest = send({ key })
        await started

        const waiting = await send({ key })
        progress.emit('released')
        const slow = await slowRequest

        expect(waiting.status).toBe(409)
        expect(waiting.body).toMatchObject({ code: 'REQUEST_IN_PROGRESS' })
        expect(slow.status).toBe(201)
        expect(await countStored()).toEqual({ effects: 1, keys: 1 })
    })

    it('cleanup_whenSomeKeysExpired_deletesOnlyThose', async () => {
        const [currentKey, expiredKey] = [randomUUID(), randomUUID()]
        await send({ key: currentKey })
        await send({ key: expiredKey })
        const { expiresAt } = await prisma.idempotencyRecord.findFirstOrThrow({
            where: { idempotencyKey: currentKey },
        })
        await prisma.idempotencyRecord.updateMany({
            where: { idempotencyKey: expiredKey },
            data: { expiresAt: new Date(Date.now() - 1) },
        })

        await app.get(IdempotencyCleanupService).deleteExpiredRecords()

        const remaining = await prisma.idempotencyRecord.findMany()
        expect(Math.abs(expiresAt.getTime() - Date.now() - ONE_DAY)).toBeLessThan(ONE_MINUTE)
        expect(remaining.map(record => record.idempotencyKey)).toEqual([currentKey])
    })
})
