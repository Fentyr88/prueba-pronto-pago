import { Request } from 'express'

export const getRequestPath = (request: Request): string =>
    request.originalUrl.split('?', 1)[0] ?? request.originalUrl
