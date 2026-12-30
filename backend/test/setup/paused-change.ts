import { EventEmitter, once } from 'node:events'
import { NestExpressApplication } from '@nestjs/platform-express'
import { CreditLinesService } from '../../src/credit-lines/credit-lines.service'
import { NegotiationTransitionsService } from '../../src/negotiations/negotiation-transitions.service'

interface PausedChange {
    applied: Promise<unknown>
    resume: () => void
}

type ChangingService = Record<string, (...inputs: unknown[]) => Promise<unknown>>

const pauseNextChange = (service: object, method: string): PausedChange => {
    const progress = new EventEmitter()
    const changingService = service as ChangingService
    const applyChange = changingService[method]?.bind(service)
    jest.spyOn(changingService, method).mockImplementationOnce(async (...inputs) => {
        const result = await applyChange?.(...inputs)
        progress.emit('applied')
        await once(progress, 'resumed')
        return result
    })
    return { applied: once(progress, 'applied'), resume: () => progress.emit('resumed') }
}

export const pauseNextCreditChange = (
    app: NestExpressApplication,
    operation: 'reserve' | 'release',
): PausedChange => pauseNextChange(app.get(CreditLinesService), operation)

export const pauseNextTransition = (
    app: NestExpressApplication,
    operation: 'retry' | 'close',
): PausedChange => pauseNextChange(app.get(NegotiationTransitionsService), operation)
