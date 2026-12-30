import { computed, inject, Injectable, signal } from '@angular/core'
import { Router } from '@angular/router'

export type UserRole = 'SUPPLIER' | 'OPERATOR'

export interface SessionUser {
    email: string
    role: UserRole
    supplierId: string | null
}

export interface LoginResponse {
    accessToken: string
    expiresInSeconds: number
    user: SessionUser
}

interface StoredSession {
    accessToken: string
    expiresAt: number
    user: SessionUser
}

type SessionEndReason = 'closed' | 'expired'

const STORAGE_KEY = 'early-payment.session'
const LAST_USER_KEY = 'early-payment.last-user'

const readStoredSession = (): StoredSession | null =>
    JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as StoredSession | null

@Injectable({ providedIn: 'root' })
export class SessionService {
    private readonly router = inject(Router)
    private readonly session = signal(readStoredSession())
    private readonly lastEndReason = signal<SessionEndReason | null>(null)

    readonly user = computed(() => this.session()?.user ?? null)
    readonly accessToken = computed(() => this.session()?.accessToken ?? null)
    readonly endReason = this.lastEndReason.asReadonly()

    start({ accessToken, expiresInSeconds, user }: LoginResponse): void {
        const session = { accessToken, expiresAt: Date.now() + expiresInSeconds * 1000, user }
        if (sessionStorage.getItem(LAST_USER_KEY) !== user.email) {
            sessionStorage.clear()
        }
        sessionStorage.setItem(LAST_USER_KEY, user.email)
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
        this.session.set(session)
        this.lastEndReason.set(null)
    }

    end(reason: SessionEndReason): void {
        if (reason === 'closed') {
            sessionStorage.clear()
        }
        sessionStorage.removeItem(STORAGE_KEY)
        this.session.set(null)
        this.lastEndReason.set(reason)
        void this.router.navigateByUrl('/login')
    }

    hasExpired(): boolean {
        const session = this.session()
        return session !== null && Date.now() >= session.expiresAt
    }
}
