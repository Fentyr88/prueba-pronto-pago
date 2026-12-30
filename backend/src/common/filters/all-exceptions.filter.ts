import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { Request, Response } from 'express'
import { getCorrelationId } from '../correlation/correlation-context'
import { ERROR_CATALOG } from '../errors/error-catalog'
import { ErrorResponse } from '../errors/error-response.dto'
import { translateError } from '../errors/translate-error'
import { getRequestPath } from '../http/request-path'

const RETRY_AFTER_SECONDS = 5
const SECURITY_STATUSES: readonly number[] = [
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
]

const describeCause = (exception: unknown): Record<string, unknown> => {
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
        return { errorName: exception.name, databaseCode: exception.code }
    }
    if (exception instanceof Prisma.PrismaClientInitializationError) {
        return { errorName: exception.name, databaseCode: exception.errorCode }
    }
    return exception instanceof Error
        ? { errorName: exception.name, stack: exception.stack }
        : { errorName: 'UnknownError' }
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
    private readonly logger = new Logger(AllExceptionsFilter.name)

    catch(exception: unknown, host: ArgumentsHost): void {
        const http = host.switchToHttp()
        const request = http.getRequest<Request>()
        const response = http.getResponse<Response>()
        const { code, details } = translateError(exception)
        const { statusCode, message } = ERROR_CATALOG[code]
        const body: ErrorResponse = {
            statusCode,
            code,
            message,
            details,
            correlationId: getCorrelationId() ?? '',
            timestamp: new Date().toISOString(),
            path: getRequestPath(request),
        }

        if (SECURITY_STATUSES.includes(statusCode)) {
            this.logger.warn({ event: 'request_rejected', code })
        }
        if (Number(statusCode) >= Number(HttpStatus.INTERNAL_SERVER_ERROR)) {
            this.logger.error({ event: 'request_failed', code, ...describeCause(exception) })
        }
        if (statusCode === HttpStatus.SERVICE_UNAVAILABLE) {
            response.setHeader('Retry-After', RETRY_AFTER_SECONDS)
        }
        response.status(statusCode).json(body)
    }
}
