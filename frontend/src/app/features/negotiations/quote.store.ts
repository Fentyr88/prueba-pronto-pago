import { computed, inject, Injectable, signal } from '@angular/core'
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop'
import { exhaustMap, filter, of, Subject, switchMap } from 'rxjs'
import { isUnresolved, UNKNOWN_RESULT } from '../../core/api-error'
import { AsyncState, toAsyncState } from '../../core/async-state'
import { PendingOperationService } from '../../core/pending-operation.service'
import { CreditLine } from '../invoices/invoices.models'
import { InvoicesService } from '../invoices/invoices.service'
import { NegotiationResult, Quote } from './negotiations.models'
import { NegotiationsService } from './negotiations.service'
import { countDown } from './quote-countdown'

export type QuoteView = 'loading' | 'open' | 'expired' | 'unresolved' | 'finished'

@Injectable()
export class QuoteStore {
    private readonly negotiationsService = inject(NegotiationsService)
    private readonly invoicesService = inject(InvoicesService)
    private readonly pendingOperations = inject(PendingOperationService)
    private readonly loads = new Subject<string>()
    private readonly confirmations = new Subject<string>()
    private readonly quoteId = signal('')
    private readonly quoteState = signal<AsyncState<Quote>>({ status: 'loading' })
    private readonly confirmationState = signal<AsyncState<NegotiationResult>>({
        status: 'idle',
    })

    private readonly hasNoChanges = signal(false)

    readonly isUnchanged = this.hasNoChanges.asReadonly()
    readonly quote = this.quoteState.asReadonly()
    readonly confirmation = this.confirmationState.asReadonly()

    readonly remainingSeconds = toSignal(
        toObservable(this.quoteState).pipe(
            switchMap(state =>
                state.status === 'success' ? countDown(state.value.remainingSeconds) : of(null),
            ),
        ),
        { initialValue: null },
    )

    readonly creditLine = toSignal(
        toObservable(this.quoteState).pipe(
            filter(state => state.status === 'success'),
            switchMap(({ value }) =>
                this.invoicesService.getCreditLine(value.payerId).pipe(toAsyncState),
            ),
        ),
        { initialValue: { status: 'idle' } satisfies AsyncState<CreditLine> },
    )

    readonly view = computed<QuoteView>(() => {
        const confirmation = this.confirmationState()
        const quote = this.quoteState()
        if (confirmation.status === 'success') {
            return 'finished'
        }
        if (confirmation.status === 'error' && isUnresolved(confirmation.error)) {
            return 'unresolved'
        }
        if (quote.status !== 'success') {
            return 'loading'
        }
        return this.getQuoteView(quote.value, confirmation.status === 'loading')
    })

    constructor() {
        this.loads
            .pipe(
                switchMap(id => this.negotiationsService.getNegotiation(id).pipe(toAsyncState)),
                takeUntilDestroyed(),
            )
            .subscribe(state => this.applyLoad(state))
        this.confirmations
            .pipe(
                exhaustMap(id =>
                    this.pendingOperations.send({ type: 'confirm', negotiationId: id }, key =>
                        this.negotiationsService.requestAction('confirm', id, key),
                    ),
                ),
                takeUntilDestroyed(),
            )
            .subscribe(state => this.applyConfirmation(state))
    }

    open(id: string): void {
        this.quoteId.set(id)
        this.hasNoChanges.set(false)
        if (this.pendingOperations.findBlocking()?.negotiationId === id) {
            this.quoteState.set({ status: 'idle' })
            this.confirmationState.set({ status: 'error', error: UNKNOWN_RESULT })
            return
        }
        this.reopen()
    }

    load(): void {
        this.loads.next(this.quoteId())
    }

    confirm(): void {
        this.hasNoChanges.set(false)
        this.confirmations.next(this.quoteId())
    }

    continue(): void {
        this.pendingOperations.release()
        this.reopen()
    }

    private reopen(): void {
        this.quoteState.set({ status: 'loading' })
        this.confirmationState.set({ status: 'idle' })
        this.load()
    }

    private getQuoteView({ status }: Quote, isConfirming: boolean): QuoteView {
        if (status !== 'QUOTED' && status !== 'EXPIRED') {
            return 'finished'
        }
        const hasExpired = status === 'EXPIRED' || this.remainingSeconds() === 0
        return hasExpired && !isConfirming ? 'expired' : 'open'
    }

    private applyConfirmation(state: AsyncState<NegotiationResult>): void {
        this.confirmationState.set(state)
        const isAnswered =
            state.status === 'success' || (state.status === 'error' && !isUnresolved(state.error))
        if (isAnswered) {
            this.load()
        }
    }

    private applyLoad(state: AsyncState<Quote>): void {
        const isRefreshing = state.status === 'loading' && this.quoteState().status === 'success'
        if (isRefreshing && this.view() !== 'unresolved') {
            return
        }
        this.quoteState.set(state)
        if (state.status === 'success') {
            this.applyKnownStatus(state.value)
        }
    }

    private applyKnownStatus({ status, remainingSeconds }: Quote): void {
        const canStillBeConfirmed = status === 'QUOTED' && remainingSeconds > 0
        if (canStillBeConfirmed) {
            this.hasNoChanges.set(this.view() === 'unresolved')
            return
        }
        this.finishConfirmation()
        this.confirmationState.set({ status: 'idle' })
    }

    private finishConfirmation(): void {
        const operation = this.pendingOperations.find()
        if (operation?.type === 'confirm' && operation.negotiationId === this.quoteId()) {
            this.pendingOperations.finish()
        }
    }
}
