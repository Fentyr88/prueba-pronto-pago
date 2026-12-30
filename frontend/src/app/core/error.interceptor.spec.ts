import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api-error'
import { errorInterceptor } from './error.interceptor'
import { SessionService } from './session.service'

const URL = '/resource'
const RETRY_WINDOW_MILLISECONDS = 5_000

const createBody = (code: string) => ({
    code,
    message: 'Message',
    details: [],
    correlationId: 'correlation-1',
})

describe('errorInterceptor', () => {
    const session = { end: vi.fn() }
    let http: HttpClient
    let backend: HttpTestingController
    let receivedError: ApiError | undefined

    const send = (method: 'GET' | 'POST') => {
        http.request(method, URL).subscribe({ error: (error: ApiError) => (receivedError = error) })
    }

    beforeEach(() => {
        vi.useFakeTimers()
        session.end.mockReset()
        receivedError = undefined
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([errorInterceptor])),
                provideHttpClientTesting(),
                { provide: SessionService, useValue: session },
            ],
        })
        http = TestBed.inject(HttpClient)
        backend = TestBed.inject(HttpTestingController)
    })

    afterEach(() => {
        backend.verify()
        vi.useRealTimers()
    })

    it.each([
        { status: 0, body: new ProgressEvent('error'), code: 'NETWORK_ERROR' },
        { status: 429, body: createBody('TOO_MANY_REQUESTS'), code: 'TOO_MANY_REQUESTS' },
        { status: 502, body: '<html></html>', code: 'UNEXPECTED_ERROR' },
    ])('request_whenItFails_becomesApiError ($status, $code)', ({ status, body, code }) => {
        send('POST')

        backend.expectOne(URL).flush(body, { status, statusText: 'Failure' })

        expect(receivedError?.code).toBe(code)
    })

    it('request_whenThereIsNoAnswer_becomesNetworkError', () => {
        send('POST')
        backend.expectOne(URL)

        vi.advanceTimersByTime(10_000)

        expect(receivedError?.code).toBe('NETWORK_ERROR')
    })

    it.each([
        { method: 'GET' as const, status: 503, retries: 2 },
        { method: 'GET' as const, status: 500, retries: 0 },
        { method: 'POST' as const, status: 503, retries: 0 },
    ])(
        'request_whenItFails_isRetriedOnlyIfSafe ($method $status, $retries retries)',
        ({ method, status, retries }) => {
            send(method)

            for (let sent = 0; sent <= retries; sent++) {
                expect(receivedError).toBeUndefined()
                backend.expectOne(URL).flush(null, { status, statusText: 'Failure' })
                vi.advanceTimersByTime(RETRY_WINDOW_MILLISECONDS)
            }

            expect(receivedError).toBeDefined()
        },
    )

    it.each([
        { code: 'UNAUTHENTICATED', endings: [['expired']] },
        { code: 'INVALID_CREDENTIALS', endings: [] },
    ])('request_whenAnswerIs401_endsSessionOnlyForInvalidToken ($code)', ({ code, endings }) => {
        send('POST')

        backend.expectOne(URL).flush(createBody(code), { status: 401, statusText: 'Unauthorized' })

        expect(session.end.mock.calls).toEqual(endings)
    })
})
