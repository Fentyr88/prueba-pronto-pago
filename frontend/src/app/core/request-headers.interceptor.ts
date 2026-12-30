import { HttpInterceptorFn } from '@angular/common/http'
import { inject } from '@angular/core'
import { SessionService } from './session.service'

export const requestHeadersInterceptor: HttpInterceptorFn = (request, next) => {
    const accessToken = inject(SessionService).accessToken()
    return next(
        request.clone({
            setHeaders: {
                'x-correlation-id': crypto.randomUUID(),
                ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
            },
        }),
    )
}
