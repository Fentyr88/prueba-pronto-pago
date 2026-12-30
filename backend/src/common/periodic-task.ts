import { Logger } from '@nestjs/common'

interface PeriodicTaskOptions {
    intervalMilliseconds: number
    failureEvent: string
    logger: Logger
    run: () => Promise<void>
}

export interface PeriodicTask {
    stop: () => Promise<void>
}

export const startPeriodicTask = ({
    intervalMilliseconds,
    failureEvent,
    logger,
    run,
}: PeriodicTaskOptions): PeriodicTask => {
    let currentRun: Promise<void> | undefined
    const timer = setInterval(() => {
        currentRun ??= run()
            .catch((error: unknown) => {
                const errorName = error instanceof Error ? error.name : 'UnknownError'
                logger.error({ event: failureEvent, errorName })
            })
            .finally(() => {
                currentRun = undefined
            })
    }, intervalMilliseconds)

    return {
        stop: async () => {
            clearInterval(timer)
            await currentRun
        },
    }
}
