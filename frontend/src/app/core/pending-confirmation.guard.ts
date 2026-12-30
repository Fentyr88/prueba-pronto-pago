import { inject } from '@angular/core'
import { CanActivateFn, Router } from '@angular/router'
import { PendingOperationService } from './pending-operation.service'

export const resumePendingConfirmation: CanActivateFn = () => {
    const operation = inject(PendingOperationService).find()
    return (
        operation?.type !== 'confirm' ||
        inject(Router).createUrlTree(['/quotes', operation.negotiationId])
    )
}
