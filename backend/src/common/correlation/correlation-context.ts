import { AsyncLocalStorage } from 'node:async_hooks'

const correlationStorage = new AsyncLocalStorage<string>()

export const runWithCorrelationId = (correlationId: string, operation: () => void): void =>
    correlationStorage.run(correlationId, operation)

export const getCorrelationId = (): string | undefined => correlationStorage.getStore()
