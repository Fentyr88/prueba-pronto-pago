import { EventEmitter, once } from 'node:events'
import { NestExpressApplication } from '@nestjs/platform-express'
import { CreditLinesService } from '../../src/credit-lines/credit-lines.service'

interface PausedCreditChange {
    applied: Promise<unknown>
    resume: () => void
}

export const pauseNextCreditChange = (
    app: NestExpressApplication,
    operation: 'reserve' | 'release',
): PausedCreditChange => {
    const progress = new EventEmitter()
    const creditLinesService = app.get(CreditLinesService)
    const method = operation as 'reserve'
    const changeCredit = creditLinesService[method].bind(creditLinesService)
    jest.spyOn(creditLinesService, method).mockImplementationOnce(async (tx, change) => {
        const result = await changeCredit(tx, change)
        progress.emit('applied')
        await once(progress, 'resumed')
        return result
    })
    return { applied: once(progress, 'applied'), resume: () => progress.emit('resumed') }
}
