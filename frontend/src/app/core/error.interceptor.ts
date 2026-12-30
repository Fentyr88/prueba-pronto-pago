import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http'
import { inject } from '@angular/core'
import { catchError, retry, throwError, timeout, timer } from 'rxjs'
import { isNetworkFailure, toApiError } from './api-error'
import { SessionService } from './session.service'

const REQUEST_TIMEOUT_MILLISECONDS = 10_000
const READ_RETRIES = 2
const FIRST_RETRY_DELAY_MILLISECONDS = 500
const RETRYABLE_STATUSES = [429, 503]

const isRetryable = (error: unknown): boolean =>
    isNetworkFailure(error) ||
    (error instanceof HttpErrorResponse && RETRYABLE_STATUSES.includes(error.status))

export const errorInterceptor: HttpInterceptorFn = (request, next) => {
    const session = inject(SessionService)

    return next(request).pipe(
        timeout(REQUEST_TIMEOUT_MILLISECONDS),
        retry({
            count: request.method === 'GET' ? READ_RETRIES : 0,
            delay: (error: unknown, attempt) =>
                isRetryable(error)
                    ? timer(FIRST_RETRY_DELAY_MILLISECONDS * 2 ** (attempt - 1))
                    : throwError(() => error),
        }),
        catchError((error: unknown) => {
            const apiError = toApiError(error)
            if (apiError.code === 'UNAUTHENTICATED') {
                session.end('expired')
            }
            return throwError(() => apiError)
        }),
    )
}
