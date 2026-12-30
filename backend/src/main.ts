import 'reflect-metadata'
import { Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { NestExpressApplication } from '@nestjs/platform-express'
import { AppModule } from './app.module'
import { configureApp } from './app.setup'
import { ClockService } from './common/clock/clock.service'
import { CorrelatedLogger } from './common/logging/correlated-logger'
import { EnvironmentVariables } from './config/environment-variables'

const startApplication = async (): Promise<void> => {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
        abortOnError: false,
        bodyParser: false,
        logger: new CorrelatedLogger(),
    })
    const { PORT, BUSINESS_CLOCK_START } = app.get(EnvironmentVariables)

    configureApp(app)
    await app.listen(PORT)
    new Logger('Application').log({
        event: 'application_started',
        port: PORT,
        businessClockStart: BUSINESS_CLOCK_START,
        businessTime: app.get(ClockService).now().toISOString(),
    })
}

startApplication().catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : 'Unknown error'
    new CorrelatedLogger().fatal({ event: 'application_not_started', reason })
    process.exitCode = 1
})
