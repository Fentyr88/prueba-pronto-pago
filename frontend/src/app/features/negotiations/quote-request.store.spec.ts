import { provideHttpClient, withInterceptors } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { provideRouter } from '@angular/router'
import { expect, it } from 'vitest'
import { API_URL } from '../../core/api-url'
import { errorInterceptor } from '../../core/error.interceptor'
import { QuoteRequestStore } from './quote-request.store'

it.each([
    { invoiceIds: ['INV-002', 'INV-001'], isSameKey: true },
    { invoiceIds: ['INV-001'], isSameKey: false },
])('request_afterLostAnswer_reusesKeyOnlyForSameBatch ($invoiceIds)', scenario => {
    sessionStorage.clear()
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            QuoteRequestStore,
        ],
    })
    const store = TestBed.inject(QuoteRequestStore)
    const backend = TestBed.inject(HttpTestingController)
    const expectRequest = () => backend.expectOne(`${API_URL}/negotiations`)

    store.request(['INV-001', 'INV-002'])
    const lostRequest = expectRequest()
    lostRequest.error(new ProgressEvent('error'))
    store.request(scenario.invoiceIds)

    const firstKey = lostRequest.request.headers.get('Idempotency-Key')
    const secondKey = expectRequest().request.headers.get('Idempotency-Key')
    expect(secondKey === firstKey).toBe(scenario.isSameKey)
})
