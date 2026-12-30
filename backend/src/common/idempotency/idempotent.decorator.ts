import { createHash } from 'node:crypto'
import { createParamDecorator, ExecutionContext } from '@nestjs/common'
import { Request, Response } from 'express'
import { DomainError } from '../errors/domain-error'
import { getRequestPath } from '../http/request-path'

const KEY_HEADER = 'Idempotency-Key'
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export interface IdempotentRequest {
    key: string
    hash: string
    successStatus: number
}

const getKey = (request: Request): string => {
    const key = request.header(KEY_HEADER)
    if (!key) {
        throw new DomainError('IDEMPOTENCY_KEY_REQUIRED')
    }
    if (!UUID_PATTERN.test(key)) {
        throw new DomainError('VALIDATION_FAILED', [
            { field: KEY_HEADER, messages: [`${KEY_HEADER} must be a UUID`] },
        ])
    }
    return key
}

const isTextList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every(item => typeof item === 'string')

const sortTextLists = (_name: string, value: unknown): unknown =>
    isTextList(value) ? value.toSorted((left, right) => (left < right ? -1 : 1)) : value

const hashRequest = (request: Request): string => {
    const body = JSON.stringify(request.body ?? {}, sortTextLists)
    return createHash('sha256')
        .update([request.method, getRequestPath(request), body].join('\n'))
        .digest('hex')
}

export const Idempotent = createParamDecorator(
    (_options: unknown, context: ExecutionContext): IdempotentRequest => {
        const http = context.switchToHttp()
        const request = http.getRequest<Request>()
        return {
            key: getKey(request),
            hash: hashRequest(request),
            successStatus: http.getResponse<Response>().statusCode,
        }
    },
)
