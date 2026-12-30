import { AsyncLocalStorage } from 'node:async_hooks'

const correlationStorage = new AsyncLocalStorage<string>()

export const runWithCorrelationId = <T>(correlationId: string, operation: () => T): T =>
    correlationStorage.run(correlationId, operation)

export const getCorrelationId = (): string | undefined => correlationStorage.getStore()
