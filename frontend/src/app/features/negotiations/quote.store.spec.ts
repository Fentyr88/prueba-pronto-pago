import { provideHttpClient, withInterceptors } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { provideRouter } from '@angular/router'
import { beforeEach, describe, expect, it } from 'vitest'
import { API_URL } from '../../core/api-url'
import { errorInterceptor } from '../../core/error.interceptor'
import { PendingOperationService } from '../../core/pending-operation.service'
import { QuoteStore } from './quote.store'

const QUOTE_ID = 'quote-1'
const QUOTE_URL = `${API_URL}/negotiations/${QUOTE_ID}`
const CONFIRM_URL = `${QUOTE_URL}/confirm`

describe('QuoteStore', () => {
    let store: QuoteStore
    let pendingOperations: PendingOperationService
    let backend: HttpTestingController

    beforeEach(() => {
        sessionStorage.clear()
        TestBed.configureTestingModule({
            providers: [
                provideRouter([{ path: '**', children: [] }]),
                provideHttpClient(withInterceptors([errorInterceptor])),
                provideHttpClientTesting(),
                QuoteStore,
            ],
        })
        store = TestBed.inject(QuoteStore)
        pendingOperations = TestBed.inject(PendingOperationService)
        backend = TestBed.inject(HttpTestingController)
        store.open(QUOTE_ID)
    })

    it('confirm_whenSent_hasAlreadySavedItsKey', () => {
        store.confirm()

        const { request } = backend.expectOne(CONFIRM_URL)
        expect(pendingOperations.find()).toEqual({
            type: 'confirm',
            key: request.headers.get('Idempotency-Key'),
            negotiationId: QUOTE_ID,
        })
    })

    it('confirm_whenCalledTwiceAtOnce_sendsOneRequest', () => {
        store.confirm()
        store.confirm()

        expect(backend.match(CONFIRM_URL)).toHaveLength(1)
    })

    it.each([
        { status: 202, code: 'CONFIRMED', isKept: false },
        { status: 400, code: 'VALIDATION_FAILED', isKept: false },
        { status: 403, code: 'FORBIDDEN', isKept: false },
        { status: 404, code: 'NEGOTIATION_NOT_FOUND', isKept: false },
        { status: 409, code: 'INSUFFICIENT_CREDIT', isKept: false },
        { status: 409, code: 'QUOTE_EXPIRED', isKept: false },
        { status: 409, code: 'NEGOTIATION_NOT_CONFIRMABLE', isKept: false },
        { status: 422, code: 'INVOICES_NOT_ELIGIBLE', isKept: false },
        { status: 422, code: 'IDEMPOTENCY_KEY_REUSED', isKept: false },
        { status: 409, code: 'REQUEST_IN_PROGRESS', isKept: true },
        { status: 429, code: 'TOO_MANY_REQUESTS', isKept: true },
        { status: 503, code: 'SERVICE_UNAVAILABLE', isKept: true },
        { status: 500, code: 'INTERNAL_ERROR', isKept: true },
        { status: 401, code: 'UNAUTHENTICATED', isKept: true },
        { status: 502, code: undefined, isKept: true },
    ])('confirm_whenAnswered_keepsKeyOnlyIfUnresolved ($status $code)', answer => {
        const { status, code, isKept } = answer
        store.confirm()
        const firstRequest = backend.expectOne(CONFIRM_URL)
        const firstKey = firstRequest.request.headers.get('Idempotency-Key')

        firstRequest.flush(code ? { code, details: [] } : null, { status, statusText: 'Answer' })
        expect(pendingOperations.find() !== null).toBe(isKept)

        store.confirm()
        const secondKey = backend.expectOne(CONFIRM_URL).request.headers.get('Idempotency-Key')
        expect(secondKey === firstKey).toBe(isKept)
    })
})
