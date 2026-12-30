import { inject } from '@angular/core'
import { CanActivateFn, Router } from '@angular/router'
import { SessionService, UserRole } from './session.service'

export const HOME_BY_ROLE: Record<UserRole, string> = {
    SUPPLIER: '/invoices',
    OPERATOR: '/negotiations',
}

export const requireRole =
    (...roles: UserRole[]): CanActivateFn =>
    () => {
        const session = inject(SessionService)
        const router = inject(Router)
        const user = session.user()

        if (!user) {
            return router.parseUrl('/login')
        }
        if (session.hasExpired()) {
            session.end('expired')
            return false
        }
        return roles.includes(user.role) || router.parseUrl(HOME_BY_ROLE[user.role])
    }

export const redirectSignedInUser: CanActivateFn = () => {
    const user = inject(SessionService).user()
    return user === null || inject(Router).parseUrl(HOME_BY_ROLE[user.role])
}
