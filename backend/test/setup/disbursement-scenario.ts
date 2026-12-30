import { EventEmitter, once } from 'node:events'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import { EnvironmentVariables } from '../../src/config/environment-variables'
import { DisbursementResultsService } from '../../src/disbursements/disbursement-results.service'
import { DisbursementsService } from '../../src/disbursements/disbursements.service'
import { TreasuryGateway } from '../../src/treasury/treasury.gateway'
import { runCommand } from './run-command'

const LONG_AGO = new Date('2000-01-01T00:00:00Z')

export const PAID_ONCE = {
    status: 'DISBURSED',
    reserved: '0.00',
    used: '12500.50',
    invoices: ['NEGOTIATED', 'NEGOTIATED'],
    movements: ['RESERVE', 'USE'],
    events: ['QUOTED', 'CONFIRMED', 'DISBURSING', 'DISBURSED'],
    attempts: ['SUCCEEDED'],
    pendingMessages: 0,
    payments: ['12288.00'],
}

interface PausedCall {
    requested: Promise<unknown>
    resume: () => void
    countRequests: () => number
}

export const configure = (
    app: NestExpressApplication,
    changes: Partial<EnvironmentVariables>,
): void => {
    const environment = app.get(EnvironmentVariables)
    for (const [name, value] of Object.entries(changes)) {
        jest.replaceProperty(environment, name as 'TREASURY_TIMEOUT_SECONDS', value as number)
    }
}

export const failNextPayment = (
    app: NestExpressApplication,
    error: Error,
    hasPaid: boolean,
): void => {
    const treasury = app.get(TreasuryGateway)
    const pay = treasury.pay.bind(treasury)
    jest.spyOn(treasury, 'pay').mockImplementationOnce(async payment => {
        await (hasPaid ? pay(payment) : Promise.resolve())
        throw error
    })
}

export const spyOnPayments = (app: NestExpressApplication): jest.SpyInstance =>
    jest.spyOn(app.get(TreasuryGateway), 'pay')

export const spyOnLookups = (
    app: NestExpressApplication,
): jest.SpyInstance<Promise<string | null>> => jest.spyOn(app.get(TreasuryGateway), 'findPaymentId')

export const deliverMessages = (app: NestExpressApplication): Promise<void> =>
    app.get(DisbursementsService).processPendingMessages()

export const redeliver = async (negotiationId: string): Promise<void> => {
    const { exitCode } = await runCommand('redeliver-message', negotiationId)
    expect(exitCode).toBe(0)
}

export const expireLeases = async (prisma: PrismaClient): Promise<void> => {
    await prisma.outboxMessage.updateMany({ data: { leaseExpiresAt: LONG_AGO } })
    await prisma.disbursementAttempt.updateMany({ data: { leaseExpiresAt: LONG_AGO } })
}

export const endRetryWait = async (prisma: PrismaClient): Promise<void> => {
    await prisma.outboxMessage.updateMany({ data: { availableAt: LONG_AGO } })
}

export const pauseNextTreasuryCall = (
    app: NestExpressApplication,
    operation: 'pay' | 'findPaymentId',
    answer?: () => Promise<string | null>,
): PausedCall => {
    const progress = new EventEmitter()
    const treasury = app.get(TreasuryGateway)
    const method = operation as 'pay'
    const callTreasury = treasury[method].bind(treasury)
    const spy = jest.spyOn(treasury, method).mockImplementationOnce(async request => {
        progress.emit('requested')
        await once(progress, 'resumed')
        return answer ? (answer() as Promise<string>) : callTreasury(request)
    })
    return {
        requested: once(progress, 'requested'),
        resume: () => progress.emit('resumed'),
        countRequests: () => spy.mock.calls.length,
    }
}

export const stopProcessBeforeSaving = (
    app: NestExpressApplication,
    operation: 'recordPayment' | 'recordLookup',
    savedResults = 0,
): void => {
    const resultsService = app.get(DisbursementResultsService)
    const method = operation as 'recordPayment'
    const saveResult = resultsService[method].bind(resultsService)
    const spy = jest.spyOn(resultsService, method)
    for (let saved = 0; saved < savedResults; saved++) {
        spy.mockImplementationOnce(saveResult)
    }
    spy.mockRejectedValueOnce(new Error('process stopped'))
}

export const readStoredState = async (prisma: PrismaClient, id: string): Promise<object> => {
    const [creditLine, payments, negotiation] = await Promise.all([
        prisma.creditLine.findUniqueOrThrow({ where: { payerId: 'P-001' } }),
        prisma.treasuryPayment.findMany(),
        prisma.negotiation.findUniqueOrThrow({
            where: { id },
            include: {
                invoices: { include: { invoice: true } },
                creditMovements: { orderBy: { id: 'asc' } },
                events: { orderBy: { id: 'asc' } },
                attempts: { orderBy: [{ cycle: 'asc' }, { number: 'asc' }] },
                outboxMessages: { where: { processedAt: null } },
            },
        }),
    ])
    return {
        status: negotiation.status,
        reserved: creditLine.reservedAmount.toFixed(2),
        used: creditLine.usedAmount.toFixed(2),
        invoices: negotiation.invoices.map(({ invoice }) => invoice.status),
        movements: negotiation.creditMovements.map(movement => movement.type),
        events: negotiation.events.map(event => event.toStatus ?? event.type),
        attempts: negotiation.attempts.map(attempt => attempt.outcome),
        pendingMessages: negotiation.outboxMessages.length,
        payments: payments.map(payment => payment.amount.toFixed(2)),
    }
}
