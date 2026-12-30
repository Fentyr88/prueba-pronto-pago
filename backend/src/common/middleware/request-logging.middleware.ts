import { AsyncResource } from 'node:async_hooks'
import { Logger } from '@nestjs/common'
import { NextFunction, Request, Response } from 'express'
import { getRequestPath } from '../http/request-path'

const logger = new Logger('HttpRequest')

export const logFinishedRequest = (
    request: Request,
    response: Response,
    next: NextFunction,
): void => {
    const startedAt = performance.now()

    response.on(
        'finish',
        AsyncResource.bind(() =>
            logger.log({
                event: 'http_request',
                method: request.method,
                path: getRequestPath(request),
                statusCode: response.statusCode,
                durationMilliseconds: Math.round(performance.now() - startedAt),
            }),
        ),
    )
    next()
}
