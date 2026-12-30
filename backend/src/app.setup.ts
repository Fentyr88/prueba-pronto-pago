import { ValidationPipe } from '@nestjs/common'
import { NestExpressApplication } from '@nestjs/platform-express'
import helmet from 'helmet'
import { createValidationError } from './common/errors/create-validation-error'
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter'
import { CorrelatedLogger } from './common/logging/correlated-logger'
import { assignCorrelationId, CORRELATION_HEADER } from './common/middleware/correlation.middleware'
import { logFinishedRequest } from './common/middleware/request-logging.middleware'
import { forbidResponseStorage } from './common/middleware/response-storage.middleware'
import { EnvironmentVariables } from './config/environment-variables'

export const API_PREFIX = 'api'

const JSON_BODY_LIMIT = '100kb'

export const configureApp = (app: NestExpressApplication): void => {
    const environment = app.get(EnvironmentVariables)

    app.useLogger(new CorrelatedLogger())
    app.set('trust proxy', environment.TRUST_PROXY_HOPS)
    app.use(assignCorrelationId, logFinishedRequest)
    app.use(helmet(), forbidResponseStorage)
    app.enableCors({
        origin: environment.CORS_ORIGIN,
        exposedHeaders: [CORRELATION_HEADER, 'Retry-After'],
    })
    app.useBodyParser('json', { limit: JSON_BODY_LIMIT })
    app.setGlobalPrefix(API_PREFIX)
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
            exceptionFactory: createValidationError,
        }),
    )
    app.useGlobalFilters(new AllExceptionsFilter())
    app.enableShutdownHooks()
}
