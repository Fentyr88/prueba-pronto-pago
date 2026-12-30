import { inject, Injectable, signal } from '@angular/core'
import { takeUntilDestroyed } from '@angular/core/rxjs-interop'
import { Router } from '@angular/router'
import { exhaustMap, Subject } from 'rxjs'
import { isUnresolved, UNKNOWN_RESULT } from '../../core/api-error'
import { AsyncState, toAsyncState } from '../../core/async-state'
import { PendingOperationService } from '../../core/pending-operation.service'
import { Quote } from './negotiations.models'
import { NegotiationsService } from './negotiations.service'

@Injectable()
export class QuoteRequestStore {
    private readonly negotiationsService = inject(NegotiationsService)
    private readonly pendingOperations = inject(PendingOperationService)
    private readonly router = inject(Router)
    private readonly requests = new Subject<string[]>()

    readonly interruptedInvoiceIds = this.findInterruptedInvoiceIds()
    private readonly requestState = signal<AsyncState<Quote>>(
        this.interruptedInvoiceIds.length > 0
            ? { status: 'error', error: UNKNOWN_RESULT }
            : { status: 'idle' },
    )
    readonly state = this.requestState.asReadonly()

    constructor() {
        this.requests
            .pipe(
                exhaustMap(invoiceIds =>
                    this.negotiationsService
                        .createQuote(invoiceIds, this.startOperation(invoiceIds))
                        .pipe(toAsyncState),
                ),
                takeUntilDestroyed(),
            )
            .subscribe(state => this.applyState(state))
    }

    request(invoiceIds: Iterable<string>): void {
        this.requests.next([...invoiceIds].sort())
    }

    reset(): void {
        this.requestState.set({ status: 'idle' })
    }

    private findInterruptedInvoiceIds(): string[] {
        const operation = this.pendingOperations.find()
        return operation?.type === 'quote' ? operation.invoiceIds : []
    }

    private startOperation(invoiceIds: string[]): string {
        const operation = this.pendingOperations.find()
        if (operation?.type === 'quote' && operation.invoiceIds.join() === invoiceIds.join()) {
            return operation.key
        }
        const key = crypto.randomUUID()
        this.pendingOperations.save({ type: 'quote', key, invoiceIds })
        return key
    }

    private applyState(state: AsyncState<Quote>): void {
        this.requestState.set(state)
        if (state.status === 'success') {
            this.pendingOperations.finish()
            this.reset()
            void this.router.navigate(['/quotes', state.value.id])
        } else if (state.status === 'error' && !isUnresolved(state.error)) {
            this.pendingOperations.finish()
        }
    }
}
