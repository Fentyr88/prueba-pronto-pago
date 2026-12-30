import { Injectable } from '@angular/core'

export type PendingOperation =
    | { type: 'quote'; key: string; invoiceIds: string[] }
    | { type: 'confirm'; key: string; negotiationId: string }

const STORAGE_KEY = 'early-payment.pending-operation'

@Injectable({ providedIn: 'root' })
export class PendingOperationService {
    save(operation: PendingOperation): void {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(operation))
    }

    find(): PendingOperation | null {
        return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as PendingOperation | null
    }

    finish(): void {
        sessionStorage.removeItem(STORAGE_KEY)
    }
}
