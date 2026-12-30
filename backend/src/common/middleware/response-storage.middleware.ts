import { NextFunction, Request, Response } from 'express'

export const forbidResponseStorage = (
    _request: Request,
    response: Response,
    next: NextFunction,
): void => {
    response.setHeader('Cache-Control', 'no-store')
    next()
}
