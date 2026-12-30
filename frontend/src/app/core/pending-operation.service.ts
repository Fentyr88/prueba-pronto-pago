import { Injectable } from '@angular/core'
import { Observable, of, tap } from 'rxjs'
import { ApiError, isUnresolved, OTHER_OPERATION_PENDING } from './api-error'
import { AsyncState, toAsyncState } from './async-state'

export type PendingIntent =
    | { type: 'quote'; invoiceIds: string[] }
    | { type: 'confirm'; negotiationId: string }
    | { type: 'cancel' | 'retry' | 'close'; negotiationId: string; eventCount: number }

export type PendingOperation = PendingIntent & { key: string; isReleased?: boolean }

type BlockingOperation = Exclude<PendingOperation, { type: 'quote' }>

const STORAGE_KEY = 'early-payment.pending-operation'

const getTarget = (intent: PendingIntent): string =>
    intent.type === 'quote' ? intent.invoiceIds.join() : intent.negotiationId

const isSameIntent = (first: PendingIntent, second: PendingIntent): boolean =>
    first.type === second.type && getTarget(first) === getTarget(second)

@Injectable({ providedIn: 'root' })
export class PendingOperationService {
    send<T>(
        intent: PendingIntent,
        request: (key: string) => Observable<T>,
    ): Observable<AsyncState<T>> {
        const key = this.start(intent)
        return key === null
            ? of({ status: 'error', error: OTHER_OPERATION_PENDING })
            : request(key).pipe(
                  toAsyncState,
                  tap(state => this.applyAnswer(state)),
              )
    }

    start(intent: PendingIntent): string | null {
        const operation = this.find()
        if (operation && isSameIntent(operation, intent)) {
            this.save({ ...operation, isReleased: undefined })
            return operation.key
        }
        if (this.findBlocking()) {
            return null
        }
        const key = crypto.randomUUID()
        this.save({ ...intent, key })
        return key
    }

    find(): PendingOperation | null {
        return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as PendingOperation | null
    }

    findBlocking(): BlockingOperation | null {
        const operation = this.find()
        return operation && operation.type !== 'quote' && !operation.isReleased ? operation : null
    }

    release(): void {
        const operation = this.find()
        if (operation) {
            this.save({ ...operation, isReleased: true })
        }
    }

    finish(): void {
        sessionStorage.removeItem(STORAGE_KEY)
    }

    private save(operation: PendingOperation): void {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(operation))
    }

    private applyAnswer(state: AsyncState<unknown>): void {
        if (state.status === 'success') {
            this.finish()
        } else if (state.status === 'error') {
            this.applyError(state.error)
        }
    }

    private applyError(error: ApiError): void {
        if (error.code === 'TREASURY_STATUS_UNKNOWN') {
            this.release()
        } else if (!isUnresolved(error)) {
            this.finish()
        }
    }
}
