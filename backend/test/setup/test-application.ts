import { ModuleMetadata } from '@nestjs/common'
import { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { AppModule } from '../../src/app.module'
import { configureApp } from '../../src/app.setup'
import { EnvironmentVariables } from '../../src/config/environment-variables'
import { validateEnvironment } from '../../src/config/env.validation'

const TEST_ENVIRONMENT = {
    BUSINESS_CLOCK_START: '2026-03-02T10:00:00-05:00',
    CORS_ORIGIN: 'http://frontend.test',
    PORT: '3000',
    DATABASE_CONNECTION_LIMIT: '5',
    DATABASE_POOL_TIMEOUT_SECONDS: '5',
    DATABASE_CONNECT_TIMEOUT_SECONDS: '3',
}

interface TestApplicationOptions {
    environment?: NodeJS.ProcessEnv
    controllers?: ModuleMetadata['controllers']
}

export const createTestApplication = async ({
    environment = {},
    controllers = [],
}: TestApplicationOptions = {}): Promise<NestExpressApplication> => {
    const configuration = validateEnvironment({
        DATABASE_URL: process.env.DATABASE_URL,
        ...TEST_ENVIRONMENT,
        ...environment,
    })
    const testingModule = await Test.createTestingModule({ imports: [AppModule], controllers })
        .overrideProvider(EnvironmentVariables)
        .useValue(configuration)
        .compile()
    const app = testingModule.createNestApplication<NestExpressApplication>({ bodyParser: false })

    configureApp(app)
    await app.listen(0)
    return app
}
