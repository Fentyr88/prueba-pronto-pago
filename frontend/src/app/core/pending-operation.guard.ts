import { inject } from '@angular/core'
import { CanActivateFn, Router } from '@angular/router'
import { PendingOperationService } from './pending-operation.service'

export const resumePendingOperation: CanActivateFn = (_route, { url }) => {
    const operation = inject(PendingOperationService).findBlocking()
    if (!operation) {
        return true
    }
    const section = operation.type === 'confirm' ? 'quotes' : 'negotiations'
    const screen = inject(Router).createUrlTree([section, operation.negotiationId])
    return url === screen.toString() || screen
}
