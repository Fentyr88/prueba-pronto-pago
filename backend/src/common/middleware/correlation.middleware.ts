import { randomUUID } from 'node:crypto'
import { NextFunction, Request, Response } from 'express'
import { runWithCorrelationId } from '../correlation/correlation-context'

export const CORRELATION_HEADER = 'x-correlation-id'

const CORRELATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{6,62}[A-Za-z0-9]$/

export const assignCorrelationId = (
    request: Request,
    response: Response,
    next: NextFunction,
): void => {
    const receivedId = request.header(CORRELATION_HEADER)
    const correlationId =
        receivedId && CORRELATION_ID_PATTERN.test(receivedId) ? receivedId : randomUUID()

    response.setHeader(CORRELATION_HEADER, correlationId)
    runWithCorrelationId(correlationId, next)
}
