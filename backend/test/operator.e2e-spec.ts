import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import { seedDatabase } from '../prisma/seed-database'
import { ClockService } from '../src/common/clock/clock.service'
import {
    configure,
    deliverMessages,
    failNextPayment,
    PAID_ONCE,
    pauseNextTreasuryCall,
    readStoredState,
    spyOnLookups,
    spyOnPayments,
} from './setup/disbursement-scenario'
import { NegotiationsClient } from './setup/negotiations-client'
import { pauseNextTransition } from './setup/paused-change'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase, waitForBlockedTransaction } from './setup/test-database'

const CONNECTION_LOST = new Error('connection lost')

interface ListedNegotiations {
    items: { id: string; supplierId: string }[]
    total: number
}

describe('operator', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication
    let client: NegotiationsClient

    const setBusinessTime = (instant: string): void => {
        jest.spyOn(app.get(ClockService), 'now').mockReturnValue(new Date(instant))
    }

    const confirmBatch = async (
        invoiceIds = ['INV-001', 'INV-002'],
        supplierId = 'S-001',
    ): Promise<string> => {
        const { id } = await client.quote(invoiceIds, { supplierId })
        await client.confirm(id, { supplierId })
        return id
    }

    const createFailedNegotiation = async (): Promise<string> => {
        const id = await confirmBatch()
        configure(app, { TREASURY_MODE: 'PERMANENT_REJECTION' })
        await deliverMessages(app)
        configure(app, { TREASURY_MODE: 'OK' })
        return id
    }

    const loseTheNextPayment = (): void => {
        failNextPayment(app, CONNECTION_LOST, true)
        const lookupSpy = spyOnLookups(app)
        for (let lookup = 0; lookup < 3; lookup++) {
            lookupSpy.mockRejectedValueOnce(CONNECTION_LOST)
        }
    }

    const createFailedNegotiationWithLostPayment = async (): Promise<string> => {
        const id = await confirmBatch()
        loseTheNextPayment()
        await deliverMessages(app)
        return id
    }

    const readAttempts = async (negotiationId: string): Promise<string[]> => {
        const attempts = await prisma.disbursementAttempt.findMany({
            where: { negotiationId },
            orderBy: [{ cycle: 'asc' }, { number: 'asc' }],
        })
        return attempts.map(({ cycle, number, outcome }) => `${cycle}.${number} ${outcome}`)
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

    it.each([
        ['confirm', 'S-001', () => client.quote(['INV-001']).then(({ id }) => id)],
        ['cancel', 'S-001', () => confirmBatch()],
        ['retry', null, () => createFailedNegotiation()],
        ['close', null, () => createFailedNegotiation()],
    ])('%s_whenTheBodyHasFields_isRejectedAndFreesTheKey', async (route, supplierId, prepare) => {
        const path = `/${await prepare()}/${route}`
        const options = { supplierId, key: randomUUID() }
        const id = path.split('/')[1] ?? ''
        const stateBefore = await readStoredState(prisma, id)

        const rejected = await client.post(path, { amount: '1.00', status: 'DISBURSED' }, options)
        const stateAfter = await readStoredState(prisma, id)
        const accepted = await client.post(path, {}, options)
        const repeated = await client.post(path, undefined, options)

        const { code, details } = rejected.body as { code: string; details: { field: string }[] }
        expect(rejected.status).toBe(400)
        expect(code).toBe('VALIDATION_FAILED')
        expect(details.map(detail => detail.field)).toEqual(['amount', 'status'])
        expect(stateAfter).toEqual(stateBefore)
        expect(accepted.ok).toBe(true)
        expect(repeated.status).toBe(accepted.status)
        expect(repeated.body).toEqual(accepted.body)
    })

    it('listNegotiations_whenFiltered_showsAllToTheOperatorAndOnlyTheirOwnToASupplier', async () => {
        const first = await confirmBatch(['INV-001'])
        const second = await confirmBatch(['INV-010'], 'S-002')
        const { id: quoted } = await client.quote(['INV-003'])

        const all = await client.read('', null)
        const confirmed = await client.read('?status=CONFIRMED', null)
        const ownConfirmed = await client.read('?status=CONFIRMED', 'S-001')
        const detail = await client.read(`/${second}`, null)
        const invalid = await client.read('?status=PAID', null)

        const { items, total } = all.body as ListedNegotiations
        expect(items.map(item => [item.id, item.supplierId])).toEqual([
            [quoted, 'S-001'],
            [second, 'S-002'],
            [first, 'S-001'],
        ])
        expect(total).toBe(3)
        expect(confirmed.body).toMatchObject({ items: [{ id: second }, { id: first }], total: 2 })
        expect(ownConfirmed.body).toMatchObject({ items: [{ id: first }], total: 1 })
        expect(detail.body).toMatchObject({ id: second, supplierId: 'S-002' })
        expect(invalid.status).toBe(400)
        expect(invalid.body).toMatchObject({
            code: 'VALIDATION_FAILED',
            details: [{ field: 'status' }],
        })
    })

    it('retry_whenAttemptsWereUsedUp_opensAnotherCycleWithTheSameReference', async () => {
        const correlationId = randomUUID()
        configure(app, { TREASURY_MODE: 'TRANSIENT_ERROR', TREASURY_TRANSIENT_FAILURES: 5 })
        const id = await confirmBatch()
        await deliverMessages(app)
        const failed = await client.read(`/${id}`, null)
        const paymentSpy = spyOnPayments(app)

        const response = await client.retry(id, { correlationId })
        await deliverMessages(app)

        const { paymentReference } = await prisma.negotiation.findUniqueOrThrow({ where: { id } })
        const retryEvents = await prisma.negotiationEvent.findMany({
            where: { negotiationId: id, correlationId },
            orderBy: { id: 'asc' },
        })
        const references = paymentSpy.mock.calls.map(
            ([payment]) => (payment as { reference: string }).reference,
        )
        expect(failed.body).toMatchObject({ status: 'DISBURSEMENT_FAILED' })
        expect(response.status).toBe(202)
        expect(response.body).toEqual({ id, status: 'DISBURSING' })
        expect(references).toEqual([paymentReference, paymentReference, paymentReference])
        expect(retryEvents[0]).toMatchObject({
            fromStatus: 'DISBURSEMENT_FAILED',
            toStatus: 'DISBURSING',
            actor: client.getUserId(null),
        })
        expect(retryEvents.map(event => event.type)).toEqual([
            'DISBURSING',
            'LOOKUP_NOT_PAID',
            'PAYMENT_TRANSIENT_ERROR',
            'LOOKUP_NOT_PAID',
            'PAYMENT_TRANSIENT_ERROR',
            'LOOKUP_NOT_PAID',
            'DISBURSED',
        ])
        expect(await readAttempts(id)).toEqual([
            '1.1 TRANSIENT_ERROR',
            '1.2 TRANSIENT_ERROR',
            '1.3 TRANSIENT_ERROR',
            '2.1 TRANSIENT_ERROR',
            '2.2 TRANSIENT_ERROR',
            '2.3 SUCCEEDED',
        ])
        expect(await readStoredState(prisma, id)).toMatchObject({
            status: 'DISBURSED',
            reserved: PAID_ONCE.reserved,
            used: PAID_ONCE.used,
            payments: PAID_ONCE.payments,
        })
    })

    it('retry_whenThePaymentAlreadyExisted_finishesWithoutPayingAgain', async () => {
        const id = await createFailedNegotiationWithLostPayment()
        const stateBefore = await readStoredState(prisma, id)
        const paymentSpy = spyOnPayments(app).mockClear()

        await client.retry(id)
        await deliverMessages(app)

        expect(stateBefore).toMatchObject({ status: 'DISBURSEMENT_FAILED' })
        expect(paymentSpy).not.toHaveBeenCalled()
        expect(await readStoredState(prisma, id)).toMatchObject({
            status: 'DISBURSED',
            used: PAID_ONCE.used,
            payments: PAID_ONCE.payments,
        })
    })

    it('close_whenThereIsNoPayment_releasesEverythingWithoutLockingDuringTheLookup', async () => {
        const id = await createFailedNegotiation()
        const lookup = pauseNextTreasuryCall(app, 'findPaymentId')

        const pendingClose = client.close(id)
        await lookup.requested
        const unlockedRows = await prisma.$queryRaw<unknown[]>`
            SELECT n.id FROM negotiation n JOIN outbox_message m ON m.negotiation_id = n.id
            FOR UPDATE NOWAIT`.finally(lookup.resume)
        const response = await pendingClose

        const state = await readStoredState(prisma, id)
        const nextId = await confirmBatch()
        expect(unlockedRows).toHaveLength(1)
        expect(response.status).toBe(200)
        expect(response.body).toEqual({ id, status: 'CLOSED' })
        expect(state).toMatchObject({
            status: 'CLOSED',
            reserved: '0.00',
            used: '0.00',
            movements: ['RESERVE', 'RELEASE'],
            payments: [],
        })
        expect(await readStoredState(prisma, nextId)).toMatchObject({ status: 'CONFIRMED' })
    })

    it.each([
        ['wasExecuted', 409, 'PAYMENT_ALREADY_EXECUTED'],
        ['isUnknown', 503, 'TREASURY_STATUS_UNKNOWN'],
    ])('close_whenThePayment_%s_changesNothing', async (_result, status, code) => {
        const id = await createFailedNegotiationWithLostPayment()
        const stateBefore = await readStoredState(prisma, id)
        if (code === 'TREASURY_STATUS_UNKNOWN') {
            configure(app, { TREASURY_TIMEOUT_SECONDS: 0.1 })
            spyOnLookups(app).mockImplementationOnce(() => new Promise(() => undefined))
        }

        const response = await client.close(id)

        expect(response.status).toBe(status)
        expect(response.body).toMatchObject({ code })
        expect(await readStoredState(prisma, id)).toEqual(stateBefore)
    })

    it('close_whenRepeatedWithTheSameKey_answersTheSameEvenIfTreasuryIsDown', async () => {
        const id = await createFailedNegotiation()
        const key = randomUUID()
        const lookupSpy = spyOnLookups(app).mockRejectedValueOnce(CONNECTION_LOST)

        const unknown = await client.close(id, { key })
        const closed = await client.close(id, { key })
        lookupSpy.mockClear().mockRejectedValue(CONNECTION_LOST)
        const repeated = await client.close(id, { key })

        expect([unknown.status, closed.status, repeated.status]).toEqual([503, 200, 200])
        expect(repeated.body).toEqual(closed.body)
        expect(lookupSpy).not.toHaveBeenCalled()
        expect(await readStoredState(prisma, id)).toMatchObject({
            movements: ['RESERVE', 'RELEASE'],
        })
    })

    it.each([
        ['close', 'retry', 'NEGOTIATION_NOT_RETRYABLE', 'CLOSED'],
        ['retry', 'close', 'NEGOTIATION_NOT_CLOSABLE', 'DISBURSING'],
        ['retry', 'retry', 'NEGOTIATION_NOT_RETRYABLE', 'DISBURSING'],
    ] as const)(
        'operator_when_%s_competesWith_%s_onlyTheFirstHappens',
        async (firstAction, secondAction, code, finalStatus) => {
            const id = await createFailedNegotiation()
            const firstChange = pauseNextTransition(app, firstAction)

            const pendingWinner = client[firstAction](id)
            await firstChange.applied
            const pendingLoser = client[secondAction](id)
            await waitForBlockedTransaction(prisma)
            firstChange.resume()
            const [winner, loser] = await Promise.all([pendingWinner, pendingLoser])

            expect(winner.body).toEqual({ id, status: finalStatus })
            expect(loser.status).toBe(409)
            expect(loser.body).toMatchObject({ code })
            expect(await readStoredState(prisma, id)).toMatchObject({
                status: finalStatus,
                movements: finalStatus === 'CLOSED' ? ['RESERVE', 'RELEASE'] : ['RESERVE'],
            })
        },
    )

    it('close_whenAnotherCyclePaidDuringTheLookup_changesNothing', async () => {
        const id = await createFailedNegotiation()
        const lookup = pauseNextTreasuryCall(app, 'findPaymentId', () => Promise.resolve(null))
        const pendingClose = client.close(id)
        await lookup.requested
        await client.retry(id)
        spyOnLookups(app).mockResolvedValueOnce(null)
        loseTheNextPayment()
        await deliverMessages(app)
        const stateBefore = await readStoredState(prisma, id)

        lookup.resume()
        const response = await pendingClose

        expect(stateBefore).toMatchObject({
            status: 'DISBURSEMENT_FAILED',
            payments: PAID_ONCE.payments,
        })
        expect(response.status).toBe(503)
        expect(response.body).toMatchObject({ code: 'TREASURY_STATUS_UNKNOWN' })
        expect(await readStoredState(prisma, id)).toEqual(stateBefore)
    })

    it('change_whenStateOrRoleDoesNotAllowIt_isRejectedWithADifferentError', async () => {
        const id = await confirmBatch()
        await deliverMessages(app)

        const responses = [
            await client.cancel(id),
            await client.retry(id),
            await client.close(id),
            await client.retry(id, { supplierId: 'S-001' }),
            await client.close(id, { supplierId: 'S-001' }),
            await client.retry(randomUUID()),
            await client.close(randomUUID()),
        ]

        expect(
            responses.map(({ status, body }) => [status, (body as { code: string }).code]),
        ).toEqual([
            [409, 'NEGOTIATION_NOT_CANCELLABLE'],
            [409, 'NEGOTIATION_NOT_RETRYABLE'],
            [409, 'NEGOTIATION_NOT_CLOSABLE'],
            [403, 'FORBIDDEN'],
            [403, 'FORBIDDEN'],
            [404, 'NEGOTIATION_NOT_FOUND'],
            [404, 'NEGOTIATION_NOT_FOUND'],
        ])
        expect(await readStoredState(prisma, id)).toEqual(PAID_ONCE)
    })

    it('retry_whenItIsSaturday_looksUpThatDayAndPaysOnMonday', async () => {
        const id = await createFailedNegotiation()
        const lookupSpy = spyOnLookups(app)
        setBusinessTime('2026-03-14T10:00:00-05:00')

        await client.retry(id)
        await deliverMessages(app)
        await deliverMessages(app)
        const saturdayLookups = lookupSpy.mock.calls.length
        const saturdayState = await readStoredState(prisma, id)
        setBusinessTime('2026-03-16T00:00:00-05:00')
        await deliverMessages(app)

        expect(saturdayLookups).toBe(1)
        expect(saturdayState).toMatchObject({ status: 'DISBURSING', payments: [] })
        expect(await readAttempts(id)).toEqual(['1.1 PERMANENT_REJECTION', '2.1 SUCCEEDED'])
        expect(await readStoredState(prisma, id)).toMatchObject({
            status: 'DISBURSED',
            payments: PAID_ONCE.payments,
        })
    })
})
