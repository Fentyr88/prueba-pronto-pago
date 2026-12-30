import { ConsoleLogger } from '@nestjs/common'
import { getCorrelationId } from '../correlation/correlation-context'

type JsonLogOptions = Parameters<ConsoleLogger['getJsonLogObject']>[1]
type JsonLogObject = ReturnType<ConsoleLogger['getJsonLogObject']>

export class CorrelatedLogger extends ConsoleLogger {
    constructor() {
        super({ json: true, colors: false })
    }

    protected override getJsonLogObject(message: unknown, options: JsonLogOptions): JsonLogObject {
        const logObject = super.getJsonLogObject(message, options)
        const correlationId = getCorrelationId()
        return correlationId ? Object.assign(logObject, { correlationId }) : logObject
    }
}
