import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { Prisma, PrismaClient } from '@prisma/client'
import { seedDatabase } from '../prisma/seed-database'
import { ClockService } from '../src/common/clock/clock.service'
import { CreditLinesService } from '../src/credit-lines/credit-lines.service'
import { NegotiationsClient } from './setup/negotiations-client'
import { pauseNextCreditChange } from './setup/paused-change'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase, waitForBlockedTransaction } from './setup/test-database'

describe('POST /api/negotiations/:id/confirm', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication
    let client: NegotiationsClient

    const readReservations = async (): Promise<object> => {
        const [creditLine, movements, messages, invoices, confirmed] = await Promise.all([
            prisma.creditLine.findUniqueOrThrow({ where: { payerId: 'P-001' } }),
            prisma.creditMovement.count(),
            prisma.outboxMessage.count(),
            prisma.negotiationInvoice.findMany({
                where: { reservedAt: { not: null } },
                orderBy: { invoiceId: 'asc' },
            }),
            prisma.negotiation.count({ where: { status: 'CONFIRMED' } }),
        ])
        return {
            reserved: creditLine.reservedAmount.toFixed(2),
            movements,
            messages,
            invoices: invoices.map(invoice => invoice.invoiceId),
            confirmed,
        }
    }

    const NOTHING_RESERVED = {
        reserved: '0.00',
        movements: 0,
        messages: 0,
        invoices: [],
        confirmed: 0,
    }

    beforeAll(async () => {
        app = await createTestApplication()
    })

    beforeEach(async () => {
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
        client = await NegotiationsClient.create(app, prisma)
    })

    afterEach(() => jest.restoreAllMocks())

    afterAll(async () => {
        await app.close()
        await prisma.$disconnect()
    })

    it('confirm_whenRepeatedInSequenceOrInParallel_reservesOnce', async () => {
        const { id } = await client.quote(['INV-001', 'INV-002'])
        const key = randomUUID()

        const parallel = await Promise.all(
            Array.from({ length: 20 }, () => client.confirm(id, { key })),
        )
        const later = [await client.confirm(id, { key }), await client.confirm(id, { key })]

        const responses = [...parallel, ...later]
        expect(new Set(responses.map(response => response.status))).toEqual(new Set([202]))
        expect(new Set(responses.map(response => response.text)).size).toBe(1)
        expect(responses[0]?.body).toEqual({ id, status: 'CONFIRMED' })
        expect(await readReservations()).toEqual({
            reserved: '12500.50',
            movements: 1,
            messages: 1,
            invoices: ['INV-001', 'INV-002'],
            confirmed: 1,
        })
    })

    it('confirm_whenItSucceeds_recordsWhoWhenAndCorrelation', async () => {
        const { id } = await client.quote(['INV-001'])
        const correlationId = randomUUID()

        await client.confirm(id, { correlationId })

        const event = await prisma.negotiationEvent.findFirstOrThrow({
            where: { negotiationId: id, toStatus: 'CONFIRMED' },
        })
        const movement = await prisma.creditMovement.findFirstOrThrow()
        const audit = {
            negotiationId: id,
            actor: client.getUserId('S-001'),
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
        const first = await client.quote(['INV-012'])
        const second = await client.quote(['INV-011'], { supplierId: 'S-002' })

        const responses = await Promise.all([
            client.confirm(first.id),
            client.confirm(second.id, { supplierId: 'S-002' }),
        ])

        const winner = responses[0].status === 202 ? 'INV-012' : 'INV-011'
        const rejected = responses.find(response => response.status !== 202)
        expect(responses.map(response => response.status).sort()).toEqual([202, 409])
        expect(rejected?.body).toMatchObject({ code: 'INSUFFICIENT_CREDIT' })
        expect(await readReservations()).toEqual({
            reserved: '30000.00',
            movements: 1,
            messages: 1,
            invoices: [winner],
            confirmed: 1,
        })
    })

    it('confirm_whenQuoteJustExpired_isRejectedWithoutEffects', async () => {
        const { id, expiresAt } = await client.quote(['INV-001'])
        jest.spyOn(app.get(ClockService), 'now').mockReturnValue(new Date(expiresAt))

        const response = await client.confirm(id)

        expect(response.status).toBe(409)
        expect(response.body).toMatchObject({ code: 'QUOTE_EXPIRED' })
        expect(await readReservations()).toEqual(NOTHING_RESERVED)
    })

    it('confirm_whenTwoKeysCompeteForTheSameQuote_reservesOnce', async () => {
        const { id } = await client.quote(['INV-001'])

        const responses = await Promise.all([client.confirm(id), client.confirm(id)])

        const rejected = responses.find(response => response.status !== 202)
        expect(responses.map(response => response.status).sort()).toEqual([202, 409])
        expect(rejected?.body).toMatchObject({ code: 'NEGOTIATION_NOT_CONFIRMABLE' })
        expect(await readReservations()).toEqual({
            reserved: '10000.00',
            movements: 1,
            messages: 1,
            invoices: ['INV-001'],
            confirmed: 1,
        })
    })

    it('confirm_whenItWaitsForAnInvoiceTakenByAnotherQuote_explainsTheInvoice', async () => {
        const first = await client.quote(['INV-001', 'INV-002'])
        const second = await client.quote(['INV-002', 'INV-003'])
        const reservation = pauseNextCreditChange(app, 'reserve')

        const pendingWinner = client.confirm(first.id)
        await reservation.applied
        const pendingLoser = client.confirm(second.id)
        await waitForBlockedTransaction(prisma)
        reservation.resume()
        const [winner, loser] = await Promise.all([pendingWinner, pendingLoser])

        expect([winner.status, loser.status]).toEqual([202, 422])
        expect(loser.body).toMatchObject({
            code: 'INVOICES_NOT_ELIGIBLE',
            details: [{ invoiceId: 'INV-002', reason: 'INVOICE_IN_ACTIVE_NEGOTIATION' }],
        })
        expect(await readReservations()).toEqual({
            reserved: '12500.50',
            movements: 1,
            messages: 1,
            invoices: ['INV-001', 'INV-002'],
            confirmed: 1,
        })
    })

    it('confirm_whenItFailsAfterReservingCredit_leavesNothingAndCanBeRetried', async () => {
        const { id } = await client.quote(['INV-001'])
        const key = randomUUID()
        const creditLinesService = app.get(CreditLinesService)
        const reserve = creditLinesService.reserve.bind(creditLinesService)
        jest.spyOn(creditLinesService, 'reserve').mockImplementationOnce(async (tx, input) => {
            await reserve(tx, input)
            throw new Error('probe failure')
        })

        const failed = await client.confirm(id, { key })
        const reservedAfterFailure = await readReservations()
        const keysAfterFailure = await prisma.idempotencyRecord.count({
            where: { idempotencyKey: key },
        })
        const retried = await client.confirm(id, { key })

        expect(failed.status).toBe(500)
        expect(reservedAfterFailure).toEqual(NOTHING_RESERVED)
        expect(keysAfterFailure).toBe(0)
        expect(retried.status).toBe(202)
    })

    it.each([
        ['raw', (tx: Prisma.TransactionClient) => tx.$queryRaw`SELECT 1`],
        ['model', (tx: Prisma.TransactionClient) => tx.negotiation.count()],
    ])(
        'confirm_whenTheConnectionIsLostBeforeA_%s_query_isUnavailableAndCanBeRetried',
        async (_kind, queryAfterTheCut) => {
            const { id } = await client.quote(['INV-001'])
            const key = randomUUID()
            const creditLinesService = app.get(CreditLinesService)
            const reserve = creditLinesService.reserve.bind(creditLinesService)
            jest.spyOn(creditLinesService, 'reserve').mockImplementationOnce(async (tx, input) => {
                await reserve(tx, input)
                const [connection] = await tx.$queryRaw<{ pid: number }[]>`
                    SELECT pg_backend_pid() AS pid`
                await prisma.$queryRaw`SELECT pg_terminate_backend(${connection?.pid}::int)`
                await queryAfterTheCut(tx)
                return true
            })

            const failed = await client.confirm(id, { key })
            const reservedAfterFailure = await readReservations()
            const retried = await client.confirm(id, { key })

            expect(failed.status).toBe(503)
            expect(failed.body).toMatchObject({ code: 'SERVICE_UNAVAILABLE' })
            expect(failed.headers['retry-after']).toMatch(/^[1-9]\d*$/)
            expect(reservedAfterFailure).toEqual(NOTHING_RESERVED)
            expect(retried.status).toBe(202)
        },
    )

    it('confirm_whenRatesChangedAfterQuoting_keepsTheQuotedValues', async () => {
        const { id } = await client.quote(['INV-001'])
        await prisma.rateTier.updateMany({ data: { annualRate: '9.0000' } })

        const response = await client.confirm(id)

        const negotiation = await prisma.negotiation.findUniqueOrThrow({
            where: { id },
            include: { invoices: true },
        })
        expect(response.status).toBe(202)
        expect(negotiation.totalNet.toFixed(2)).toBe('9818.75')
        expect(negotiation.invoices[0]?.annualRate.toFixed(4)).toBe('0.1050')
    })

    it('confirm_whenNegotiationIsForeignOrMissing_answersTheSame', async () => {
        const { id } = await client.quote(['INV-010'], { supplierId: 'S-002' })

        const [foreign, missing] = await Promise.all([
            client.confirm(id),
            client.confirm(randomUUID()),
        ])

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
