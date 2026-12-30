import { randomUUID } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import request, { Response } from 'supertest'
import { seedDatabase } from '../prisma/seed-database'
import { ClockService } from '../src/common/clock/clock.service'
import { CreditLinesService } from '../src/credit-lines/credit-lines.service'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase } from './setup/test-database'
import { signTokenWithClaims } from './setup/test-tokens'

interface SentRequest {
    supplierId?: string
    key?: string
    correlationId?: string
}

interface QuoteBody {
    id: string
    expiresAt: string
}

describe('POST /api/negotiations/:id/confirm', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication
    let userIds: Map<string | null, string>

    const send = (
        path: string,
        body: object,
        { supplierId = 'S-001', key = randomUUID(), correlationId = randomUUID() }: SentRequest,
    ): Promise<Response> => {
        const token = signTokenWithClaims(
            { role: 'SUPPLIER', supplierId },
            { subject: userIds.get(supplierId) },
        )
        return Promise.resolve(
            request(app.getHttpServer())
                .post(`/api/negotiations${path}`)
                .set('Authorization', `Bearer ${token}`)
                .set('Idempotency-Key', key)
                .set('x-correlation-id', correlationId)
                .send(body),
        )
    }

    const quote = async (invoiceIds: string[], supplierId = 'S-001'): Promise<QuoteBody> => {
        const response = await send('', { invoiceIds }, { supplierId })
        return response.body as QuoteBody
    }

    const confirm = (id: string, options: SentRequest = {}): Promise<Response> =>
        send(`/${id}/confirm`, {}, options)

    const readReservations = async (): Promise<object> => {
        const [creditLine, movements, invoices, confirmed] = await Promise.all([
            prisma.creditLine.findUniqueOrThrow({ where: { payerId: 'P-001' } }),
            prisma.creditMovement.count(),
            prisma.negotiationInvoice.findMany({
                where: { reservedAt: { not: null } },
                orderBy: { invoiceId: 'asc' },
            }),
            prisma.negotiation.count({ where: { status: 'CONFIRMED' } }),
        ])
        return {
            reserved: creditLine.reservedAmount.toFixed(2),
            movements,
            invoices: invoices.map(invoice => invoice.invoiceId),
            confirmed,
        }
    }

    const waitForBlockedTransaction = async (): Promise<void> => {
        let blockedLocks = 0
        while (blockedLocks === 0) {
            const [result] = await prisma.$queryRaw<{ count: number }[]>`
                SELECT count(*)::int AS count FROM pg_locks WHERE NOT granted`
            blockedLocks = result?.count ?? 0
        }
    }

    const NOTHING_RESERVED = { reserved: '0.00', movements: 0, invoices: [], confirmed: 0 }

    beforeAll(async () => {
        app = await createTestApplication()
    })

    beforeEach(async () => {
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
        const users = await prisma.userAccount.findMany()
        userIds = new Map(users.map(user => [user.supplierId, user.id]))
    })

    afterEach(() => jest.restoreAllMocks())

    afterAll(async () => {
        await app.close()
        await prisma.$disconnect()
    })

    it('confirm_whenRepeatedInSequenceOrInParallel_reservesOnce', async () => {
        const { id } = await quote(['INV-001', 'INV-002'])
        const key = randomUUID()

        const parallel = await Promise.all(Array.from({ length: 20 }, () => confirm(id, { key })))
        const later = [await confirm(id, { key }), await confirm(id, { key })]

        const responses = [...parallel, ...later]
        expect(new Set(responses.map(response => response.status))).toEqual(new Set([202]))
        expect(new Set(responses.map(response => response.text)).size).toBe(1)
        expect(responses[0]?.body).toEqual({ id, status: 'CONFIRMED' })
        expect(await readReservations()).toEqual({
            reserved: '12500.50',
            movements: 1,
            invoices: ['INV-001', 'INV-002'],
            confirmed: 1,
        })
    })

    it('confirm_whenItSucceeds_recordsWhoWhenAndCorrelation', async () => {
        const { id } = await quote(['INV-001'])
        const correlationId = randomUUID()

        await confirm(id, { correlationId })

        const event = await prisma.negotiationEvent.findFirstOrThrow({
            where: { negotiationId: id, toStatus: 'CONFIRMED' },
        })
        const movement = await prisma.creditMovement.findFirstOrThrow()
        const audit = {
            negotiationId: id,
            actor: userIds.get('S-001'),
            correlationId,
            occurredAt: event.occurredAt,
        }
        expect(event).toMatchObject({ ...audit, type: 'CONFIRMED', fromStatus: 'QUOTED' })
        expect(event.occurredAt.toISOString()).toMatch(/^2026-03-02T15:0/)
        expect(movement).toMatchObject({ ...audit, payerId: 'P-001', type: 'RESERVE' })
        expect(
            [movement.amount, movement.reservedAfter, movement.usedAfter].map(amount =>
                amount.toFixed(2),
            ),
        ).toEqual(['10000.00', '10000.00', '0.00'])
    })

    it('confirm_whenTwoSuppliersExceedTheLimit_confirmsOnlyOne', async () => {
        const first = await quote(['INV-012'])
        const second = await quote(['INV-011'], 'S-002')

        const responses = await Promise.all([
            confirm(first.id),
            confirm(second.id, { supplierId: 'S-002' }),
        ])

        const winner = responses[0].status === 202 ? 'INV-012' : 'INV-011'
        const rejected = responses.find(response => response.status !== 202)
        expect(responses.map(response => response.status).sort()).toEqual([202, 409])
        expect(rejected?.body).toMatchObject({ code: 'INSUFFICIENT_CREDIT' })
        expect(await readReservations()).toEqual({
            reserved: '30000.00',
            movements: 1,
            invoices: [winner],
            confirmed: 1,
        })
    })

    it('confirm_whenQuoteJustExpired_isRejectedWithoutEffects', async () => {
        const { id, expiresAt } = await quote(['INV-001'])
        jest.spyOn(app.get(ClockService), 'now').mockReturnValue(new Date(expiresAt))

        const response = await confirm(id)

        expect(response.status).toBe(409)
        expect(response.body).toMatchObject({ code: 'QUOTE_EXPIRED' })
        expect(await readReservations()).toEqual(NOTHING_RESERVED)
    })

    it('confirm_whenTwoKeysCompeteForTheSameQuote_reservesOnce', async () => {
        const { id } = await quote(['INV-001'])

        const responses = await Promise.all([confirm(id), confirm(id)])

        const rejected = responses.find(response => response.status !== 202)
        expect(responses.map(response => response.status).sort()).toEqual([202, 409])
        expect(rejected?.body).toMatchObject({ code: 'NEGOTIATION_NOT_CONFIRMABLE' })
        expect(await readReservations()).toEqual({
            reserved: '10000.00',
            movements: 1,
            invoices: ['INV-001'],
            confirmed: 1,
        })
    })

    it('confirm_whenItWaitsForAnInvoiceTakenByAnotherQuote_explainsTheInvoice', async () => {
        const first = await quote(['INV-001', 'INV-002'])
        const second = await quote(['INV-002', 'INV-003'])
        const progress = new EventEmitter()
        const reserved = once(progress, 'reserved')
        const creditLinesService = app.get(CreditLinesService)
        const reserve = creditLinesService.reserve.bind(creditLinesService)
        jest.spyOn(creditLinesService, 'reserve').mockImplementationOnce(async (tx, input) => {
            const hasCredit = await reserve(tx, input)
            progress.emit('reserved')
            await once(progress, 'released')
            return hasCredit
        })

        const pendingWinner = confirm(first.id)
        await reserved
        const pendingLoser = confirm(second.id)
        await waitForBlockedTransaction()
        progress.emit('released')
        const [winner, loser] = await Promise.all([pendingWinner, pendingLoser])

        expect([winner.status, loser.status]).toEqual([202, 422])
        expect(loser.body).toMatchObject({
            code: 'INVOICES_NOT_ELIGIBLE',
            details: [{ invoiceId: 'INV-002', reason: 'INVOICE_IN_ACTIVE_NEGOTIATION' }],
        })
        expect(await readReservations()).toEqual({
            reserved: '12500.50',
            movements: 1,
            invoices: ['INV-001', 'INV-002'],
            confirmed: 1,
        })
    })

    it('confirm_whenItFailsAfterReservingCredit_leavesNothingAndCanBeRetried', async () => {
        const { id } = await quote(['INV-001'])
        const key = randomUUID()
        const creditLinesService = app.get(CreditLinesService)
        const reserve = creditLinesService.reserve.bind(creditLinesService)
        jest.spyOn(creditLinesService, 'reserve').mockImplementationOnce(async (tx, input) => {
            await reserve(tx, input)
            throw new Error('probe failure')
        })

        const failed = await confirm(id, { key })
        const reservedAfterFailure = await readReservations()
        const keysAfterFailure = await prisma.idempotencyRecord.count({
            where: { idempotencyKey: key },
        })
        const retried = await confirm(id, { key })

        expect(failed.status).toBe(500)
        expect(reservedAfterFailure).toEqual(NOTHING_RESERVED)
        expect(keysAfterFailure).toBe(0)
        expect(retried.status).toBe(202)
    })

    it('confirm_whenRatesChangedAfterQuoting_keepsTheQuotedValues', async () => {
        const { id } = await quote(['INV-001'])
        await prisma.rateTier.updateMany({ data: { annualRate: '9.0000' } })

        const response = await confirm(id)

        const negotiation = await prisma.negotiation.findUniqueOrThrow({
            where: { id },
            include: { invoices: true },
        })
        expect(response.status).toBe(202)
        expect(negotiation.totalNet.toFixed(2)).toBe('9818.75')
        expect(negotiation.invoices[0]?.annualRate.toFixed(4)).toBe('0.1050')
    })

    it('confirm_whenNegotiationIsForeignOrMissing_answersTheSame', async () => {
        const { id } = await quote(['INV-010'], 'S-002')

        const [foreign, missing] = await Promise.all([confirm(id), confirm(randomUUID())])

        const requestFields = { correlationId: '', timestamp: '', path: '' }
        expect([foreign.status, missing.status]).toEqual([404, 404])
        expect(missing.body).toMatchObject({ code: 'NEGOTIATION_NOT_FOUND', details: [] })
        expect({ ...(foreign.body as object), ...requestFields }).toEqual({
            ...(missing.body as object),
            ...requestFields,
        })
        expect(await readReservations()).toEqual(NOTHING_RESERVED)
    })
})
