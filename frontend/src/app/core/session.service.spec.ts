import { TestBed } from '@angular/core/testing'
import { provideRouter, Router } from '@angular/router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PendingOperationService } from './pending-operation.service'
import { LoginResponse, SessionService } from './session.service'

const LOGIN: LoginResponse = {
    accessToken: 'token',
    expiresInSeconds: 1800,
    user: { email: 'proveedor1@demo.test', role: 'SUPPLIER', supplierId: 'S-001' },
}

describe('SessionService', () => {
    beforeEach(() => {
        sessionStorage.clear()
        TestBed.configureTestingModule({
            providers: [provideRouter([{ path: '**', children: [] }])],
        })
    })

    it('end_whenSessionIsActive_removesTokenAndUserAndReturnsToLogin', () => {
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true)
        const session = TestBed.inject(SessionService)
        session.start(LOGIN)

        session.end('closed')

        expect(session.accessToken()).toBeNull()
        expect(session.user()).toBeNull()
        expect(sessionStorage).toHaveLength(0)
        expect(navigate).toHaveBeenCalledWith('/login')
    })

    it.each([
        { elapsedSeconds: 1799, expected: false },
        { elapsedSeconds: 1800, expected: true },
    ])(
        'hasExpired_whenReloaded_dependsOnTokenLifetime ($elapsedSeconds s, $expected)',
        ({ elapsedSeconds, expected }) => {
            const startedAt = Date.now()
            vi.spyOn(Date, 'now').mockReturnValue(startedAt)
            TestBed.inject(SessionService).start(LOGIN)
            TestBed.resetTestingModule().configureTestingModule({
                providers: [provideRouter([{ path: '**', children: [] }])],
            })

            vi.spyOn(Date, 'now').mockReturnValue(startedAt + elapsedSeconds * 1000)

            const reloadedSession = TestBed.inject(SessionService)
            expect(reloadedSession.user()).toEqual(LOGIN.user)
            expect(reloadedSession.hasExpired()).toBe(expected)
        },
    )

    it.each([
        { reason: 'closed' as const, nextEmail: LOGIN.user.email, isKept: false },
        { reason: 'expired' as const, nextEmail: LOGIN.user.email, isKept: true },
        { reason: 'expired' as const, nextEmail: 'proveedor2@demo.test', isKept: false },
    ])(
        'start_afterSession_keepsPendingOperationOnlyForSameExpiredUser ($reason, $nextEmail)',
        ({ reason, nextEmail, isKept }) => {
            const session = TestBed.inject(SessionService)
            const pendingOperations = TestBed.inject(PendingOperationService)
            session.start(LOGIN)
            pendingOperations.save({ type: 'confirm', key: 'key', negotiationId: 'quote-1' })

            session.end(reason)
            session.start({ ...LOGIN, user: { ...LOGIN.user, email: nextEmail } })

            expect(pendingOperations.find() !== null).toBe(isKept)
        },
    )
})
