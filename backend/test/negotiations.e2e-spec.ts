import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { NegotiationStatus, PrismaClient } from '@prisma/client'
import { seedDatabase } from '../prisma/seed-database'
import { ClockService } from '../src/common/clock/clock.service'
import { QuoteExpiryService } from '../src/negotiations/quote-expiry.service'
import { NegotiationsClient } from './setup/negotiations-client'
import { pauseNextCreditChange } from './setup/paused-change'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase, waitForBlockedTransaction } from './setup/test-database'

interface NegotiationBody {
    id: string
    remainingSeconds: number
    events: { occurredAt: string }[]
}

interface PageBody {
    items: NegotiationBody[]
}

const UUID_PATTERN = /^[0-9a-f-]{36}$/

describe('negotiations', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication
    let client: NegotiationsClient

    const setClock = (instant: string, offsetSeconds = 0): void => {
        const now = new Date(Date.parse(instant) + offsetSeconds * 1000)
        jest.spyOn(app.get(ClockService), 'now').mockReturnValue(now)
    }

    const quoteAndConfirm = async (invoiceIds: string[], supplierId = 'S-001'): Promise<string> => {
        const { id } = await client.quote(invoiceIds, { supplierId })
        await client.confirm(id, { supplierId })
        return id
    }

    const readStoredState = async (id: string): Promise<object> => {
        const [creditLine, negotiation] = await Promise.all([
            prisma.creditLine.findUniqueOrThrow({ where: { payerId: 'P-001' } }),
            prisma.negotiation.findUniqueOrThrow({
                where: { id },
                include: {
                    invoices: { where: { reservedAt: { not: null }, releasedAt: null } },
                    creditMovements: { orderBy: { id: 'asc' } },
                    events: { orderBy: { id: 'asc' } },
                },
            }),
        ])
        return {
            status: negotiation.status,
            reserved: creditLine.reservedAmount.toFixed(2),
            reservedInvoices: negotiation.invoices.map(invoice => invoice.invoiceId),
            movements: negotiation.creditMovements.map(movement => movement.type),
            events: negotiation.events.map(event => event.toStatus),
        }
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

    it('getNegotiation_whenItWasCancelled_showsTheBreakdownAndTheTimelineInOrder', async () => {
        const correlationIds = [randomUUID(), randomUUID(), randomUUID()]
        const { id } = await client.quote(['INV-002', 'INV-001'], {
            correlationId: correlationIds[0],
        })
        await client.confirm(id, { correlationId: correlationIds[1] })
        await client.cancel(id, { correlationId: correlationIds[2] })

        const response = await client.read(`/${id}`)

        const { events } = response.body as NegotiationBody
        const instants = events.map(event => event.occurredAt)
        const actor = client.getUserId('S-001')
        expect(response.status).toBe(200)
        expect(response.body).toMatchObject({
            id,
            status: 'CANCELLED',
            payerId: 'P-001',
            valueDate: '2026-03-02',
            remainingSeconds: 0,
            totalAmount: '12500.50',
            totalDiscount: '150.00',
            totalFee: '62.50',
            totalNet: '12288.00',
            invoices: [
                { invoiceId: 'INV-001', termDays: 45, annualRate: '0.1050', net: '9818.75' },
                { invoiceId: 'INV-002', termDays: 30, annualRate: '0.0900', net: '2469.25' },
            ],
        })
        expect(events).toEqual(
            [
                { type: 'QUOTED', fromStatus: null, toStatus: 'QUOTED' },
                { type: 'CONFIRMED', fromStatus: 'QUOTED', toStatus: 'CONFIRMED' },
                { type: 'CANCELLED', fromStatus: 'CONFIRMED', toStatus: 'CANCELLED' },
            ].map((event, index) => ({
                ...event,
                actor,
                correlationId: correlationIds[index],
                occurredAt: expect.stringMatching(/^2026-03-02T15:0/) as string,
            })),
        )
        expect(instants).toEqual(instants.toSorted())
    })

    it('getNegotiation_whenTimePasses_returnsTheCurrentRemainingSeconds', async () => {
        const { id, expiresAt } = await client.quote(['INV-001'])

        setClock(expiresAt, -90)
        const beforeExpiry = await client.read(`/${id}`)
        setClock(expiresAt, 60)
        const afterExpiry = await client.read(`/${id}`)

        expect((beforeExpiry.body as NegotiationBody).remainingSeconds).toBe(90)
        expect((afterExpiry.body as NegotiationBody).remainingSeconds).toBe(0)
    })

    it('listNegotiations_whenSuppliersHaveSeveral_returnsOnlyTheirOwnNewestFirst', async () => {
        const first = await client.quote(['INV-001'])
        const second = await client.quote(['INV-002'])
        await client.quote(['INV-010'], { supplierId: 'S-002' })
        const third = await client.quote(['INV-003'])

        const firstPage = await client.read('?page=1&pageSize=2')
        const secondPage = await client.read('?page=2&pageSize=2')

        expect(firstPage.status).toBe(200)
        expect((firstPage.body as PageBody).items.map(item => item.id)).toEqual([
            third.id,
            second.id,
        ])
        expect(secondPage.body).toEqual({
            items: [
                {
                    id: first.id,
                    status: 'QUOTED',
                    supplierId: 'S-001',
                    payerId: 'P-001',
                    valueDate: '2026-03-02',
                    quotedAt: expect.any(String) as string,
                    expiresAt: first.expiresAt,
                    totalAmount: '10000.00',
                    totalDiscount: '131.25',
                    totalFee: '50.00',
                    totalNet: '9818.75',
                },
            ],
            page: 2,
            pageSize: 2,
            total: 3,
        })
    })

    it('readOrCancel_whenNegotiationIsForeignOrMissing_answersTheSame', async () => {
        const foreignId = await quoteAndConfirm(['INV-010'], 'S-002')
        const stateBefore = await readStoredState(foreignId)

        const responses = await Promise.all([
            client.read(`/${foreignId}`),
            client.read(`/${randomUUID()}`),
            client.cancel(foreignId),
            client.cancel(randomUUID()),
        ])

        const comparableBodies = responses.map(response => ({
            ...(response.body as object),
            correlationId: '',
            timestamp: '',
            path: '',
        }))
        expect(responses.map(response => response.status)).toEqual([404, 404, 404, 404])
        expect(comparableBodies[0]).toMatchObject({ code: 'NEGOTIATION_NOT_FOUND', details: [] })
        expect(new Set(comparableBodies.map(body => JSON.stringify(body))).size).toBe(1)
        expect(await readStoredState(foreignId)).toEqual(stateBefore)
    })

    it('cancel_whenConfirmed_releasesCreditAndInvoicesForANewNegotiation', async () => {
        const id = await quoteAndConfirm(['INV-001', 'INV-002'])
        const correlationId = randomUUID()

        const response = await client.cancel(id, { correlationId })
        const stateAfterCancelling = await readStoredState(id)
        const next = await client.quote(['INV-001', 'INV-002'])
        const confirmedAgain = await client.confirm(next.id)

        const movement = await prisma.creditMovement.findFirstOrThrow({
            where: { negotiationId: id, type: 'RELEASE' },
        })
        expect(response.status).toBe(200)
        expect(response.body).toEqual({ id, status: 'CANCELLED' })
        expect(stateAfterCancelling).toEqual({
            status: 'CANCELLED',
            reserved: '0.00',
            reservedInvoices: [],
            movements: ['RESERVE', 'RELEASE'],
            events: ['QUOTED', 'CONFIRMED', 'CANCELLED'],
        })
        expect(movement).toMatchObject({ actor: client.getUserId('S-001'), correlationId })
        expect([movement.amount.toFixed(2), movement.reservedAfter.toFixed(2)]).toEqual([
            '12500.50',
            '0.00',
        ])
        expect(confirmedAgain.status).toBe(202)
    })

    it.each(Object.values(NegotiationStatus).filter(status => status !== 'CONFIRMED'))(
        'cancel_when_%s_isRejectedWithoutChanges',
        async status => {
            const id = await quoteAndConfirm(['INV-001'])
            await prisma.negotiation.update({ where: { id }, data: { status } })
            const stateBefore = await readStoredState(id)

            const response = await client.cancel(id)

            expect(response.status).toBe(409)
            expect(response.body).toMatchObject({ code: 'NEGOTIATION_NOT_CANCELLABLE' })
            expect(await readStoredState(id)).toEqual(stateBefore)
        },
    )

    it('cancel_whenTwoKeysCompete_releasesCreditOnce', async () => {
        await quoteAndConfirm(['INV-002'])
        const id = await quoteAndConfirm(['INV-001'])

        const release = pauseNextCreditChange(app, 'release')

        const pendingWinner = client.cancel(id)
        await release.applied
        const pendingLoser = client.cancel(id)
        await waitForBlockedTransaction(prisma)
        release.resume()
        const [winner, loser] = await Promise.all([pendingWinner, pendingLoser])

        expect([winner.status, loser.status]).toEqual([200, 409])
        expect(loser.body).toMatchObject({ code: 'NEGOTIATION_NOT_CANCELLABLE' })
        expect(await readStoredState(id)).toMatchObject({
            reserved: '2500.50',
            movements: ['RESERVE', 'RELEASE'],
        })
    })

    it('expireOverdueQuotes_whenRepeated_expiresOnlyOverdueQuotesOnce', async () => {
        const confirmedId = await quoteAndConfirm(['INV-003'])
        const overdue = await client.quote(['INV-001'])
        const current = await client.quote(['INV-001'])
        setClock(overdue.expiresAt)

        await app.get(QuoteExpiryService).expireOverdueQuotes()
        await app.get(QuoteExpiryService).expireOverdueQuotes()

        const events = await prisma.negotiationEvent.findMany({ where: { toStatus: 'EXPIRED' } })
        const negotiations = await prisma.negotiation.findMany()
        expect(new Map(negotiations.map(({ id, status }) => [id, status]))).toEqual(
            new Map([
                [confirmedId, 'CONFIRMED'],
                [overdue.id, 'EXPIRED'],
                [current.id, 'QUOTED'],
            ]),
        )
        expect(events).toHaveLength(1)
        expect(events[0]).toMatchObject({
            negotiationId: overdue.id,
            type: 'EXPIRED',
            fromStatus: 'QUOTED',
            actor: 'SYSTEM',
            correlationId: expect.stringMatching(UUID_PATTERN) as string,
            occurredAt: new Date(overdue.expiresAt),
        })
    })

    it('expireOverdueQuotes_whenAConfirmationIsInProgress_leavesItConfirmed', async () => {
        const { id, expiresAt } = await client.quote(['INV-001'])
        const reservation = pauseNextCreditChange(app, 'reserve')

        const pendingConfirmation = client.confirm(id)
        await reservation.applied
        setClock(expiresAt, 60)
        await app.get(QuoteExpiryService).expireOverdueQuotes()
        reservation.resume()
        const confirmation = await pendingConfirmation
        await app.get(QuoteExpiryService).expireOverdueQuotes()

        expect(confirmation.status).toBe(202)
        expect(await readStoredState(id)).toEqual({
            status: 'CONFIRMED',
            reserved: '10000.00',
            reservedInvoices: ['INV-001'],
            movements: ['RESERVE'],
            events: ['QUOTED', 'CONFIRMED'],
        })
    })
})
