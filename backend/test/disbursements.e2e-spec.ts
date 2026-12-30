import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { Prisma, PrismaClient } from '@prisma/client'
import { seedDatabase } from '../prisma/seed-database'
import { ClockService } from '../src/common/clock/clock.service'
import { TreasuryGateway } from '../src/treasury/treasury.gateway'
import { captureOutput } from './setup/captured-output'
import {
    deliverMessages,
    expireLeases,
    PAID_ONCE,
    pauseNextTreasuryCall,
    readStoredState,
    redeliver,
    stopProcessBeforeSaving,
} from './setup/disbursement-scenario'
import { NegotiationsClient } from './setup/negotiations-client'
import { pauseNextCreditChange } from './setup/paused-credit-change'
import { runCommand } from './setup/run-command'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase, waitForBlockedTransaction } from './setup/test-database'

describe('disbursements', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication
    let client: NegotiationsClient

    const setBusinessTime = (instant: string): void => {
        jest.spyOn(app.get(ClockService), 'now').mockReturnValue(new Date(instant))
    }

    const confirmBatch = async (correlationId = randomUUID()): Promise<string> => {
        const { id } = await client.quote(['INV-001', 'INV-002'])
        await client.confirm(id, { correlationId })
        return id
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

    it('deliver_whenConfirmed_paysTheNetOnceAndUsesTheCredit', async () => {
        const id = await confirmBatch()

        await deliverMessages(app)

        const payment = await prisma.treasuryPayment.findFirstOrThrow()
        const detail = await client.read(`/${id}`)
        expect(await readStoredState(prisma, id)).toEqual(PAID_ONCE)
        expect(detail.body).toMatchObject({
            status: 'DISBURSED',
            treasuryPaymentId: payment.id,
        })
    })

    it('deliver_whenPaid_keepsTheCorrelationOfTheConfirmation', async () => {
        const correlationId = randomUUID()
        const id = await confirmBatch(correlationId)
        const writtenLines = captureOutput()

        await deliverMessages(app)

        const events = await prisma.negotiationEvent.findMany({
            where: { negotiationId: id, actor: 'SYSTEM' },
            orderBy: { id: 'asc' },
        })
        const movement = await prisma.creditMovement.findFirstOrThrow({ where: { type: 'USE' } })
        const paymentLog = writtenLines.find(line => line.includes('payment_requested'))
        expect(
            events.map(event => [event.fromStatus, event.toStatus, event.correlationId]),
        ).toEqual([
            ['CONFIRMED', 'DISBURSING', correlationId],
            ['DISBURSING', 'DISBURSED', correlationId],
        ])
        expect(movement).toMatchObject({ actor: 'SYSTEM', correlationId })
        expect(JSON.parse(paymentLog ?? '{}')).toMatchObject({
            correlationId,
            message: { negotiationId: id },
        })
    })

    it('deliver_whenMessageIsRepeatedAfterPaying_changesNothing', async () => {
        const id = await confirmBatch()
        await deliverMessages(app)

        await redeliver(id)
        await deliverMessages(app)

        expect(await readStoredState(prisma, id)).toEqual(PAID_ONCE)
    })

    it('deliver_whenMessageIsRepeatedWhilePaying_requestsOnePayment', async () => {
        const id = await confirmBatch()
        const payment = pauseNextTreasuryCall(app, 'pay')

        const firstDelivery = deliverMessages(app)
        await payment.requested
        await redeliver(id)
        await deliverMessages(app)
        payment.resume()
        await firstDelivery

        expect(payment.countRequests()).toBe(1)
        expect(await readStoredState(prisma, id)).toEqual(PAID_ONCE)
    })

    it('deliver_whenTreasuryIsCalled_hasSavedTheAttemptAndHoldsNoLocks', async () => {
        const id = await confirmBatch()
        const payment = pauseNextTreasuryCall(app, 'pay')

        const delivery = deliverMessages(app)
        await payment.requested
        const stateDuringPayment = await readStoredState(prisma, id)
        const unlockedRows = await prisma.$queryRaw<unknown[]>`
            SELECT n.id FROM negotiation n
            JOIN outbox_message m ON m.negotiation_id = n.id
            JOIN disbursement_attempt a ON a.negotiation_id = n.id
            FOR UPDATE NOWAIT`
        payment.resume()
        await delivery

        expect(stateDuringPayment).toMatchObject({ status: 'DISBURSING', attempts: [null] })
        expect(unlockedRows).toHaveLength(1)
    })

    it.each([
        ['beforePaying', false],
        ['afterPaying', true],
    ])('deliver_whenTheProcessStops_%s_looksUpAndPaysOnce', async (_moment, hasPaid) => {
        const id = await confirmBatch()
        const treasury = app.get(TreasuryGateway)
        const pay = treasury.pay.bind(treasury)
        const paySpy = jest.spyOn(treasury, 'pay').mockImplementationOnce(async payment => {
            await (hasPaid ? pay(payment) : Promise.resolve())
            throw new Error('connection lost')
        })
        stopProcessBeforeSaving(app, 'recordPayment')
        const lookUpSpy = jest.spyOn(treasury, 'findPaymentId')

        await deliverMessages(app)
        await expireLeases(prisma)
        await deliverMessages(app)

        expect(lookUpSpy).toHaveBeenCalledTimes(1)
        expect(paySpy).toHaveBeenCalledTimes(hasPaid ? 1 : 2)
        const lookupEvent = hasPaid ? 'LOOKUP_PAID' : 'LOOKUP_NOT_PAID'
        expect(await readStoredState(prisma, id)).toEqual({
            ...PAID_ONCE,
            events: ['QUOTED', 'CONFIRMED', 'DISBURSING', lookupEvent, 'DISBURSED'],
        })
    })

    it('deliver_whenTheFirstProcessOutlivesItsLease_recordsOnePayment', async () => {
        const id = await confirmBatch()
        const payment = pauseNextTreasuryCall(app, 'pay')
        const writtenLines = captureOutput()

        const slowDelivery = deliverMessages(app)
        await payment.requested
        await expireLeases(prisma)
        await deliverMessages(app)
        payment.resume()
        await slowDelivery

        expect(writtenLines.filter(line => line.includes('disbursement_interrupted'))).toEqual([])
        expect(await readStoredState(prisma, id)).toEqual({
            ...PAID_ONCE,
            events: ['QUOTED', 'CONFIRMED', 'DISBURSING', 'LOOKUP_NOT_PAID', 'DISBURSED'],
        })
    })

    it('deliver_whenACancellationIsInProgress_doesNotPay', async () => {
        const id = await confirmBatch()
        const release = pauseNextCreditChange(app, 'release')

        const pendingCancellation = client.cancel(id)
        await release.applied
        const delivery = deliverMessages(app)
        await waitForBlockedTransaction(prisma)
        release.resume()
        const [cancellation] = await Promise.all([pendingCancellation, delivery])

        expect(cancellation.status).toBe(200)
        expect(await readStoredState(prisma, id)).toMatchObject({
            status: 'CANCELLED',
            reserved: '0.00',
            used: '0.00',
            attempts: [],
            pendingMessages: 0,
            payments: [],
        })
    })

    it('cancel_whenPaymentStartedOrFinished_isRejected', async () => {
        const id = await confirmBatch()
        const payment = pauseNextTreasuryCall(app, 'pay')

        const delivery = deliverMessages(app)
        await payment.requested
        const whilePaying = await client.cancel(id)
        payment.resume()
        await delivery
        const afterPaying = await client.cancel(id)

        for (const response of [whilePaying, afterPaying]) {
            expect(response.status).toBe(409)
            expect(response.body).toMatchObject({ code: 'NEGOTIATION_NOT_CANCELLABLE' })
        }
        expect(await readStoredState(prisma, id)).toEqual(PAID_ONCE)
    })

    it.each([
        ['ofValueDate', '2026-03-07', ['2026-03-07', '2026-03-09']],
        ['afterMissingTheValueDate', '2026-03-06', ['2026-03-07', '2026-03-08']],
    ])('deliver_waitsForTheBusinessDay_%s', async (_scenario, confirmedOn, daysWithoutPayment) => {
        setBusinessTime(`${confirmedOn}T10:00:00-05:00`)
        const id = await confirmBatch()

        for (const day of daysWithoutPayment) {
            setBusinessTime(`${day}T23:59:00-05:00`)
            await deliverMessages(app)
        }
        const stateBefore = await readStoredState(prisma, id)
        setBusinessTime('2026-03-10T00:00:00-05:00')
        await deliverMessages(app)

        expect(stateBefore).toMatchObject({ status: 'CONFIRMED', attempts: [], payments: [] })
        expect(await readStoredState(prisma, id)).toMatchObject({ status: 'DISBURSED' })
    })

    it('deliver_whenTheConfiguredDelayHasNotPassed_doesNotPay', async () => {
        const delayedApp = await createTestApplication({
            environment: { DISBURSEMENT_DELAY_SECONDS: '60' },
        })
        const { id } = await client.quote(['INV-001'])
        const confirmedAt = Date.now()
        await (await NegotiationsClient.create(delayedApp, prisma)).confirm(id)

        await deliverMessages(app)

        const { availableAt } = await prisma.outboxMessage.findFirstOrThrow()
        const delaySeconds = (availableAt.getTime() - confirmedAt) / 1000
        await delayedApp.close()
        expect(delaySeconds).toBeGreaterThanOrEqual(60)
        expect(delaySeconds).toBeLessThan(65)
        expect(await readStoredState(prisma, id)).toMatchObject({
            status: 'CONFIRMED',
            payments: [],
        })
    })

    it('pay_whenReferenceIsRepeated_returnsTheOriginalOrRejectsAnotherAmount', async () => {
        const treasury = app.get(TreasuryGateway)
        const payment = { reference: randomUUID(), amount: new Prisma.Decimal('100.00') }

        const original = await treasury.pay(payment)
        const repeated = await treasury.pay(payment)
        const otherAmount = treasury.pay({ ...payment, amount: new Prisma.Decimal('100.01') })

        await expect(otherAmount).rejects.toThrow('another amount')
        expect(repeated).toBe(original)
        expect(await treasury.findPaymentId(payment.reference)).toBe(original)
        expect(await prisma.treasuryPayment.count()).toBe(1)
    })

    it('listPayments_whenANegotiationHasTwoPayments_fails', async () => {
        const id = await confirmBatch()
        await deliverMessages(app)

        const single = await runCommand('list-payments')
        await prisma.treasuryPayment.create({
            data: { reference: `${id}-2`, amount: '12288.00', executedAt: new Date() },
        })
        const repeated = await runCommand('list-payments')

        expect(single.exitCode).toBe(0)
        expect(single.output).toContain(`${id} payments=1 amounts=12288.00`)
        expect(repeated.exitCode).toBe(1)
        expect(repeated.output).toContain(`${id} payments=2 amounts=12288.00,12288.00`)
    })
})
