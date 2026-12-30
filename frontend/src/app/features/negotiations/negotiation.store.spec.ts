import { provideHttpClient, withInterceptors } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { provideRouter } from '@angular/router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_URL } from '../../core/api-url'
import { errorInterceptor } from '../../core/error.interceptor'
import { PendingOperationService } from '../../core/pending-operation.service'
import { NegotiationStore } from './negotiation.store'
import { NegotiationAction, NegotiationStatus } from './negotiations.models'

const NEGOTIATION_URL = `${API_URL}/negotiations/negotiation-1`
const REFRESH_MILLISECONDS = 2000
const READ_RETRY_DELAYS_MILLISECONDS = [500, 1000]

describe('NegotiationStore', () => {
    let page: EnvironmentInjector
    let store: NegotiationStore
    let pendingOperations: PendingOperationService
    let backend: HttpTestingController

    const answerLoad = (status: NegotiationStatus, eventCount = 1) => {
        const events = Array.from({ length: eventCount }, () => ({}))
        backend.expectOne(NEGOTIATION_URL).flush({ id: 'negotiation-1', status, events })
    }

    const failLoad = () => {
        for (const delay of READ_RETRY_DELAYS_MILLISECONDS) {
            backend.expectOne(NEGOTIATION_URL).error(new ProgressEvent('error'))
            vi.advanceTimersByTime(delay)
        }
        backend.expectOne(NEGOTIATION_URL).error(new ProgressEvent('error'))
    }

    const setTabHidden = (isHidden: boolean) => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(isHidden)
        document.dispatchEvent(new Event('visibilitychange'))
    }

    const getShownStatus = () => {
        const state = store.negotiation()
        return state.status === 'success' ? state.value.status : null
    }

    beforeEach(() => {
        vi.useFakeTimers()
        sessionStorage.clear()
        TestBed.configureTestingModule({
            providers: [
                provideRouter([{ path: '**', children: [] }]),
                provideHttpClient(withInterceptors([errorInterceptor])),
                provideHttpClientTesting(),
            ],
        })
        page = createEnvironmentInjector([NegotiationStore], TestBed.inject(EnvironmentInjector))
        store = page.get(NegotiationStore)
        pendingOperations = TestBed.inject(PendingOperationService)
        backend = TestBed.inject(HttpTestingController)
        store.open('negotiation-1')
    })

    afterEach(() => {
        vi.restoreAllMocks()
        vi.useRealTimers()
    })

    it.each<{ status: NegotiationStatus; isUpdated: boolean }>([
        { status: 'CONFIRMED', isUpdated: true },
        { status: 'DISBURSING', isUpdated: true },
        { status: 'QUOTED', isUpdated: false },
        { status: 'DISBURSED', isUpdated: false },
        { status: 'DISBURSEMENT_FAILED', isUpdated: false },
        { status: 'CANCELLED', isUpdated: false },
        { status: 'CLOSED', isUpdated: false },
        { status: 'EXPIRED', isUpdated: false },
    ])('open_whenLoaded_updatesOnlyWhileItCanChange ($status)', ({ status, isUpdated }) => {
        answerLoad(status)

        vi.advanceTimersByTime(REFRESH_MILLISECONDS - 1)
        backend.expectNone(NEGOTIATION_URL)
        vi.advanceTimersByTime(1)

        expect(backend.match(NEGOTIATION_URL)).toHaveLength(isUpdated ? 1 : 0)
    })

    it('update_whenTabIsHiddenOrPageIsLeft_stops', () => {
        answerLoad('CONFIRMED')

        setTabHidden(true)
        vi.advanceTimersByTime(REFRESH_MILLISECONDS * 5)
        backend.expectNone(NEGOTIATION_URL)

        setTabHidden(false)
        vi.advanceTimersByTime(0)
        answerLoad('DISBURSING')
        expect(getShownStatus()).toBe('DISBURSING')

        page.destroy()
        vi.advanceTimersByTime(REFRESH_MILLISECONDS * 5)
        backend.expectNone(NEGOTIATION_URL)
    })

    it('update_whenItFails_keepsLastDataAndTriesAgain', () => {
        answerLoad('CONFIRMED')
        vi.advanceTimersByTime(REFRESH_MILLISECONDS)

        failLoad()
        expect(store.isOutdated()).toBe(true)
        expect(getShownStatus()).toBe('CONFIRMED')

        vi.advanceTimersByTime(REFRESH_MILLISECONDS)
        answerLoad('DISBURSED')
        expect(store.isOutdated()).toBe(false)
        expect(getShownStatus()).toBe('DISBURSED')
    })

    it.each<{ action: NegotiationAction; status: number; code: string; key: string }>([
        { action: 'cancel', status: 200, code: 'CANCELLED', key: 'deleted' },
        { action: 'cancel', status: 409, code: 'NEGOTIATION_NOT_CANCELLABLE', key: 'deleted' },
        { action: 'retry', status: 409, code: 'NEGOTIATION_NOT_RETRYABLE', key: 'deleted' },
        { action: 'close', status: 409, code: 'NEGOTIATION_NOT_CLOSABLE', key: 'deleted' },
        { action: 'close', status: 409, code: 'PAYMENT_ALREADY_EXECUTED', key: 'deleted' },
        { action: 'close', status: 503, code: 'TREASURY_STATUS_UNKNOWN', key: 'released' },
        { action: 'close', status: 503, code: 'SERVICE_UNAVAILABLE', key: 'blocking' },
        { action: 'retry', status: 500, code: 'INTERNAL_ERROR', key: 'blocking' },
        { action: 'cancel', status: 409, code: 'REQUEST_IN_PROGRESS', key: 'blocking' },
    ])(
        'perform_whenAnswered_deletesReleasesOrKeepsKey ($action $code, $key)',
        ({ action, status, code, key }) => {
            answerLoad('DISBURSEMENT_FAILED')
            store.perform(action)
            store.perform(action)

            backend
                .expectOne(`${NEGOTIATION_URL}/${action}`)
                .flush({ code, status: code, details: [] }, { status, statusText: 'Answer' })

            expect(pendingOperations.find() === null).toBe(key === 'deleted')
            expect(pendingOperations.findBlocking() !== null).toBe(key === 'blocking')
            expect(store.isUnresolved()).toBe(key === 'blocking')
        },
    )

    it.each([
        { eventCount: 4, isResolved: false },
        { eventCount: 6, isResolved: true },
    ])(
        'check_afterLostRetry_isResolvedOnlyIfTimelineGrew ($eventCount events)',
        ({ eventCount, isResolved }) => {
            answerLoad('DISBURSEMENT_FAILED', 4)
            store.perform('retry')
            backend.expectOne(`${NEGOTIATION_URL}/retry`).error(new ProgressEvent('error'))
            answerLoad('DISBURSEMENT_FAILED', 4)
            expect(store.isUnchanged()).toBe(false)

            store.check()
            answerLoad('DISBURSEMENT_FAILED', eventCount)

            expect(store.isUnresolved()).toBe(!isResolved)
            expect(store.isUnchanged()).toBe(!isResolved)
            expect(pendingOperations.find() === null).toBe(isResolved)
        },
    )
})
