import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import { seedDatabase } from '../prisma/seed-database'
import { ClockService } from '../src/common/clock/clock.service'
import { StuckNegotiationDetector } from '../src/disbursements/stuck-negotiation-detector'
import { TreasuryTransientError } from '../src/treasury/treasury-errors'
import { captureOutput } from './setup/captured-output'
import {
    configure,
    deliverMessages,
    endRetryWait,
    expireLeases,
    failNextPayment,
    PAID_ONCE,
    pauseNextTreasuryCall,
    readStoredState,
    redeliver,
    spyOnLookups,
    spyOnPayments,
    stopProcessBeforeSaving,
} from './setup/disbursement-scenario'
import { NegotiationsClient } from './setup/negotiations-client'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase } from './setup/test-database'

const STARTED = ['QUOTED', 'CONFIRMED', 'DISBURSING']
const RETRIED = ['PAYMENT_TRANSIENT_ERROR', 'LOOKUP_NOT_PAID']

const FRIDAY_NET = '12302.17'
const MILLISECONDS_PER_MINUTE = 60_000

const FAILED_WITHOUT_PAYMENT = {
    status: 'DISBURSEMENT_FAILED',
    reserved: '12500.50',
    used: '0.00',
    invoices: ['AVAILABLE', 'AVAILABLE'],
    movements: ['RESERVE'],
    pendingMessages: 0,
    payments: [],
}

describe('disbursement failures', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication
    let client: NegotiationsClient

    const setBusinessTime = (instant: string): void => {
        jest.spyOn(app.get(ClockService), 'now').mockReturnValue(new Date(instant))
    }

    const confirmBatch = async (): Promise<string> => {
        const { id } = await client.quote(['INV-001', 'INV-002'])
        await client.confirm(id)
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

    it('deliver_whenTreasuryFailsTwice_paysOnceInTheThirdAttempt', async () => {
        configure(app, { TREASURY_MODE: 'TRANSIENT_ERROR', TREASURY_TRANSIENT_FAILURES: 2 })
        const id = await confirmBatch()

        await deliverMessages(app)

        expect(await readStoredState(prisma, id)).toEqual({
            ...PAID_ONCE,
            events: [...STARTED, ...RETRIED, ...RETRIED, 'DISBURSED'],
            attempts: ['TRANSIENT_ERROR', 'TRANSIENT_ERROR', 'SUCCEEDED'],
        })
    })

    it('deliver_whenTreasuryPaysWithoutAnswering_looksUpAndPaysOnce', async () => {
        configure(app, { TREASURY_MODE: 'TIMEOUT_AFTER_SUCCESS', TREASURY_TIMEOUT_SECONDS: 1 })
        const id = await confirmBatch()

        await deliverMessages(app)

        const payment = await prisma.treasuryPayment.findFirstOrThrow()
        const detail = await client.read(`/${id}`)
        expect(await readStoredState(prisma, id)).toEqual({
            ...PAID_ONCE,
            events: [...STARTED, 'PAYMENT_RESULT_UNKNOWN', 'LOOKUP_PAID', 'DISBURSED'],
            attempts: ['UNKNOWN'],
        })
        expect(detail.body).toMatchObject({ status: 'DISBURSED', treasuryPaymentId: payment.id })
    })

    it('deliver_whenTreasuryRejects_failsOnceAndKeepsTheReservation', async () => {
        configure(app, { TREASURY_MODE: 'PERMANENT_REJECTION' })
        const id = await confirmBatch()

        await deliverMessages(app)

        const otherQuote = await client.quote(['INV-001'])
        expect(await readStoredState(prisma, id)).toEqual({
            ...FAILED_WITHOUT_PAYMENT,
            events: [...STARTED, 'PAYMENT_REJECTED', 'DISBURSEMENT_FAILED'],
            attempts: ['PERMANENT_REJECTION'],
        })
        expect(otherQuote).toMatchObject({
            code: 'INVOICES_NOT_ELIGIBLE',
            details: [{ invoiceId: 'INV-001', reason: 'INVOICE_IN_ACTIVE_NEGOTIATION' }],
        })
    })

    it.each([
        ['findsNoPayment', false, 'LOOKUP_NOT_PAID', 'DISBURSEMENT_FAILED'],
        ['isNotAnswered', false, 'LOOKUP_UNANSWERED', 'DISBURSEMENT_FAILED'],
        ['findsThePayment', true, 'LOOKUP_PAID', 'DISBURSED'],
    ])(
        'deliver_whenAttemptsAreUsedUpAndTheLastLookup_%s_decidesTheResult',
        async (_answer, hasPaid, lookupEvent, finalStatus) => {
            const id = await confirmBatch()
            const paymentSpy = spyOnPayments(app)
            for (const isPaidInAttempt of [false, false, hasPaid]) {
                failNextPayment(app, new TreasuryTransientError(), isPaidInAttempt)
            }
            const lookupSpy = spyOnLookups(app)
            if (lookupEvent === 'LOOKUP_UNANSWERED') {
                lookupSpy
                    .mockResolvedValueOnce(null)
                    .mockResolvedValueOnce(null)
                    .mockRejectedValueOnce(new Error('connection lost'))
            }

            await deliverMessages(app)

            const lastEvents = ['PAYMENT_TRANSIENT_ERROR', lookupEvent, finalStatus]
            expect(paymentSpy.mock.calls.length - Number(hasPaid)).toBe(3)
            expect(lookupSpy).toHaveBeenCalledTimes(3)
            expect(await readStoredState(prisma, id)).toEqual({
                ...(hasPaid ? PAID_ONCE : FAILED_WITHOUT_PAYMENT),
                events: [...STARTED, ...RETRIED, ...RETRIED, ...lastEvents],
                attempts: ['TRANSIENT_ERROR', 'TRANSIENT_ERROR', 'TRANSIENT_ERROR'],
            })
        },
    )

    it('deliver_whenLookupsNeverAnswer_failsWithoutPayingAgain', async () => {
        configure(app, { TREASURY_TIMEOUT_SECONDS: 0.1 })
        const id = await confirmBatch()
        const paymentSpy = spyOnPayments(app)
        failNextPayment(app, new Error('connection lost'), false)
        spyOnLookups(app).mockImplementation(() => new Promise(() => undefined))

        await deliverMessages(app)

        const unansweredLookups = Array.from({ length: 3 }, () => 'LOOKUP_UNANSWERED')
        expect(paymentSpy).toHaveBeenCalledTimes(1)
        expect(await readStoredState(prisma, id)).toEqual({
            ...FAILED_WITHOUT_PAYMENT,
            events: [
                ...STARTED,
                'PAYMENT_RESULT_UNKNOWN',
                ...unansweredLookups,
                'DISBURSEMENT_FAILED',
            ],
            attempts: ['UNKNOWN'],
        })
    })

    it('deliver_whenOneLookupIsNotAnswered_paysAfterTheNextOne', async () => {
        const id = await confirmBatch()
        failNextPayment(app, new TreasuryTransientError(), false)
        spyOnLookups(app).mockRejectedValueOnce(new Error('connection lost'))

        await deliverMessages(app)

        expect(await readStoredState(prisma, id)).toEqual({
            ...PAID_ONCE,
            events: [
                ...STARTED,
                'PAYMENT_TRANSIENT_ERROR',
                'LOOKUP_UNANSWERED',
                'LOOKUP_NOT_PAID',
                'DISBURSED',
            ],
            attempts: ['TRANSIENT_ERROR', 'SUCCEEDED'],
        })
    })

    it.each([
        ['beforeTheSecondPayment', 'recordPayment', false, ['LOOKUP_NOT_PAID']],
        ['afterTheSecondPayment', 'recordPayment', true, ['LOOKUP_PAID']],
        ['duringTheLookup', 'recordLookup', false, []],
    ] as const)(
        'deliver_whenTheProcessStops_%s_keepsTheCountAndPaysOnce',
        async (_moment, interruptedStep, hasPaid, extraEvents) => {
            const id = await confirmBatch()
            failNextPayment(app, new TreasuryTransientError(), false)
            if (interruptedStep === 'recordPayment') {
                failNextPayment(app, new Error('connection lost'), hasPaid)
            }
            stopProcessBeforeSaving(
                app,
                interruptedStep,
                interruptedStep === 'recordPayment' ? 1 : 0,
            )

            await deliverMessages(app)
            const stateWhenStopped = await readStoredState(prisma, id)
            await expireLeases(prisma)
            await deliverMessages(app)

            const attempts = await prisma.disbursementAttempt.findMany({
                orderBy: { number: 'asc' },
            })
            expect(stateWhenStopped).toMatchObject({ status: 'DISBURSING', pendingMessages: 1 })
            expect(attempts.map(attempt => attempt.number)).toEqual([1, 2])
            expect(await readStoredState(prisma, id)).toEqual({
                ...PAID_ONCE,
                events: [...STARTED, ...RETRIED, ...extraEvents, 'DISBURSED'],
                attempts: ['TRANSIENT_ERROR', 'SUCCEEDED'],
            })
        },
    )

    it('deliver_whenASlowProcessFailsAfterLosingItsLease_changesNothing', async () => {
        const id = await confirmBatch()
        const slowPayment = pauseNextTreasuryCall(app, 'pay', () =>
            Promise.reject(new TreasuryTransientError()),
        )
        const slowDelivery = deliverMessages(app)
        await slowPayment.requested
        await expireLeases(prisma)
        const currentPayment = pauseNextTreasuryCall(app, 'pay')
        const currentDelivery = deliverMessages(app)
        await currentPayment.requested

        slowPayment.resume()
        await slowDelivery
        currentPayment.resume()
        await currentDelivery

        expect(await readStoredState(prisma, id)).toEqual({
            ...PAID_ONCE,
            events: [...STARTED, 'LOOKUP_NOT_PAID', 'DISBURSED'],
        })
    })

    it('deliver_whenMessageIsRepeatedDuringTheLookup_looksUpOnce', async () => {
        const id = await confirmBatch()
        failNextPayment(app, new TreasuryTransientError(), true)
        const lookup = pauseNextTreasuryCall(app, 'findPaymentId')

        const firstDelivery = deliverMessages(app)
        await lookup.requested
        await redeliver(id)
        await deliverMessages(app)
        const lookupsWhilePaused = lookup.countRequests()
        lookup.resume()
        await firstDelivery

        expect(lookupsWhilePaused).toBe(1)
        expect(await readStoredState(prisma, id)).toEqual({
            ...PAID_ONCE,
            events: [...STARTED, 'PAYMENT_TRANSIENT_ERROR', 'LOOKUP_PAID', 'DISBURSED'],
            attempts: ['TRANSIENT_ERROR'],
        })
    })

    it('deliver_whenTreasuryKeepsFailing_doublesTheWaitAndRepeatingDoesNotShortenIt', async () => {
        configure(app, { TREASURY_MODE: 'TRANSIENT_ERROR', DISBURSEMENT_RETRY_SECONDS: 60 })
        const id = await confirmBatch()
        const lookupSpy = spyOnLookups(app)
        const deliverAndReadWait = async (): Promise<number> => {
            const deliveredAt = Date.now()
            await deliverMessages(app)
            const { availableAt } = await prisma.outboxMessage.findFirstOrThrow()
            return (availableAt.getTime() - deliveredAt) / 1000
        }

        const firstWait = await deliverAndReadWait()
        await redeliver(id)
        await deliverMessages(app)
        const lookupsDuringTheWait = lookupSpy.mock.calls.length
        await endRetryWait(prisma)
        const secondWait = await deliverAndReadWait()

        expect(Math.floor(firstWait / 10)).toBe(6)
        expect(lookupsDuringTheWait).toBe(0)
        expect(Math.floor(secondWait / 10)).toBe(12)
    })

    it.each([
        ['unknownAndPaid', { hasPaid: true, isInterrupted: false }, 'DISBURSED', ['UNKNOWN']],
        [
            'unknownAndNotPaid',
            { hasPaid: false, isInterrupted: false },
            'DISBURSING',
            ['UNKNOWN', 'SUCCEEDED'],
        ],
        [
            'interruptedAndNotPaid',
            { hasPaid: false, isInterrupted: true },
            'DISBURSING',
            ['SUCCEEDED'],
        ],
    ])(
        'deliver_whenFridayPaymentIs_%s_looksUpOnSaturdayAndPaysOnlyOnABusinessDay',
        async (_case, { hasPaid, isInterrupted }, weekendStatus, attempts) => {
            configure(app, { DISBURSEMENT_RETRY_SECONDS: 60 })
            setBusinessTime('2026-03-06T16:00:00-05:00')
            const id = await confirmBatch()
            failNextPayment(app, new Error('connection lost'), hasPaid)
            if (isInterrupted) {
                stopProcessBeforeSaving(app, 'recordPayment')
            }
            await deliverMessages(app)
            await expireLeases(prisma)
            await endRetryWait(prisma)
            const lookupSpy = spyOnLookups(app)

            for (const day of ['2026-03-07', '2026-03-07', '2026-03-09']) {
                setBusinessTime(`${day}T10:00:00-05:00`)
                await deliverMessages(app)
            }
            const weekendState = await readStoredState(prisma, id)
            const weekendLookups = lookupSpy.mock.calls.length
            setBusinessTime('2026-03-10T00:00:00-05:00')
            await deliverMessages(app)

            expect(weekendLookups).toBe(1)
            expect(weekendState).toMatchObject({
                status: weekendStatus,
                attempts: attempts.length > 1 ? ['UNKNOWN'] : [hasPaid ? 'UNKNOWN' : null],
                payments: hasPaid ? [FRIDAY_NET] : [],
            })
            expect(await readStoredState(prisma, id)).toMatchObject({
                status: 'DISBURSED',
                attempts,
                payments: [FRIDAY_NET],
            })
        },
    )

    describe('stuck negotiations', () => {
        const interruptPayment = async (): Promise<void> => {
            stopProcessBeforeSaving(app, 'recordPayment')
            await deliverMessages(app)
        }

        const interruptOverduePayment = async (): Promise<void> => {
            await interruptPayment()
            await endRetryWait(prisma)
        }

        const rejectPayment = async (): Promise<void> => {
            configure(app, { TREASURY_MODE: 'PERMANENT_REJECTION' })
            await deliverMessages(app)
        }

        const waitForRetry = async (): Promise<void> => {
            await interruptPayment()
            const availableAt = new Date(Date.now() + 30 * MILLISECONDS_PER_MINUTE)
            await prisma.outboxMessage.updateMany({ data: { availableAt } })
        }

        const waitForBusinessDay = async (): Promise<void> => {
            await interruptPayment()
            await prisma.outboxMessage.updateMany({ data: { payOn: new Date('2026-03-03') } })
        }

        const detectAfter = async (minutes: number): Promise<object[]> => {
            const detectedAt = Date.now() + minutes * MILLISECONDS_PER_MINUTE
            const writtenLines = captureOutput()
            jest.spyOn(Date, 'now').mockReturnValue(detectedAt)
            await app.get(StuckNegotiationDetector).warnAboutStuckNegotiations()
            jest.restoreAllMocks()
            return writtenLines
                .filter(line => line.includes('negotiation_stuck'))
                .map(line => JSON.parse(line) as object)
        }

        it('warn_whenDisbursingHasNoNewEvents_namesItWithItsLastEventAndChangesNothing', async () => {
            const id = await confirmBatch()
            await interruptPayment()
            const stateBefore = await readStoredState(prisma, id)

            const warnings = await detectAfter(6)

            const { recordedAt, correlationId } = await prisma.negotiationEvent.findFirstOrThrow({
                where: { negotiationId: id },
                orderBy: { id: 'desc' },
            })
            expect(warnings).toEqual([
                expect.objectContaining({
                    level: 'warn',
                    correlationId,
                    message: {
                        event: 'negotiation_stuck',
                        negotiationId: id,
                        lastEventAt: recordedAt.toISOString(),
                    },
                }),
            ])
            expect(await readStoredState(prisma, id)).toEqual(stateBefore)
        })

        it.each([
            ['disbursingWithinTheLimit', 4, interruptOverduePayment],
            ['waitingForItsRetry', 6, waitForRetry],
            ['waitingForTheNextBusinessDay', 6, waitForBusinessDay],
            ['confirmed', 6, () => Promise.resolve()],
            ['failed', 6, rejectPayment],
        ])('warn_whenNegotiationIs_%s_staysSilent', async (_case, minutes, prepare) => {
            await confirmBatch()
            await prepare()

            const warnings = await detectAfter(minutes)

            expect(warnings).toEqual([])
        })
    })
})
