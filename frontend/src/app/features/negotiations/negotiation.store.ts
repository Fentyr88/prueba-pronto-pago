import { computed, inject, Injectable, signal } from '@angular/core'
import { takeUntilDestroyed } from '@angular/core/rxjs-interop'
import { exhaustMap, Subject, switchMap } from 'rxjs'
import { isUnresolved, UNKNOWN_RESULT } from '../../core/api-error'
import { AsyncState, toAsyncState } from '../../core/async-state'
import { PendingOperationService } from '../../core/pending-operation.service'
import { repeatWhileLive } from './negotiation-refresh'
import {
    Negotiation,
    NegotiationAction,
    NegotiationResult,
    NegotiationStatus,
} from './negotiations.models'
import { NegotiationsService } from './negotiations.service'

@Injectable()
export class NegotiationStore {
    private readonly negotiationsService = inject(NegotiationsService)
    private readonly pendingOperations = inject(PendingOperationService)
    private readonly loads = new Subject<string>()
    private readonly requests = new Subject<NegotiationAction>()
    private readonly negotiationId = signal('')
    private readonly negotiationState = signal<AsyncState<Negotiation>>({ status: 'loading' })
    private readonly requestedAction = signal<NegotiationAction | null>(null)
    private readonly resultState = signal<AsyncState<NegotiationResult>>({ status: 'idle' })
    private readonly hasFailedRefresh = signal(false)
    private readonly hasNoChanges = signal(false)
    private readonly isCheckRunning = signal(false)

    readonly negotiation = this.negotiationState.asReadonly()
    readonly action = this.requestedAction.asReadonly()
    readonly result = this.resultState.asReadonly()
    readonly isOutdated = this.hasFailedRefresh.asReadonly()
    readonly isUnchanged = this.hasNoChanges.asReadonly()
    readonly isChecking = this.isCheckRunning.asReadonly()

    readonly status = computed<NegotiationStatus | null>(() => {
        const state = this.negotiationState()
        return state.status === 'success' ? state.value.status : null
    })

    readonly isUnresolved = computed(() => {
        const result = this.resultState()
        return result.status === 'error' && isUnresolved(result.error)
    })

    constructor() {
        this.loads
            .pipe(
                switchMap(id =>
                    this.negotiationsService
                        .getNegotiation(id)
                        .pipe(toAsyncState, repeatWhileLive(this.status)),
                ),
                takeUntilDestroyed(),
            )
            .subscribe(state => this.applyLoad(state))
        this.requests
            .pipe(
                exhaustMap(action => this.sendAction(action)),
                takeUntilDestroyed(),
            )
            .subscribe(state => this.applyResult(state))
    }

    open(id: string): void {
        const operation = this.pendingOperations.findBlocking()
        const isPending = operation?.negotiationId === id && operation.type !== 'confirm'
        this.negotiationId.set(id)
        this.negotiationState.set({ status: 'loading' })
        this.hasFailedRefresh.set(false)
        this.hasNoChanges.set(false)
        this.requestedAction.set(isPending ? operation.type : null)
        this.resultState.set(
            isPending ? { status: 'error', error: UNKNOWN_RESULT } : { status: 'idle' },
        )
        this.load()
    }

    load(): void {
        this.loads.next(this.negotiationId())
    }

    check(): void {
        this.isCheckRunning.set(true)
        this.load()
    }

    perform(action: NegotiationAction): void {
        this.requests.next(action)
    }

    repeatAction(): void {
        const action = this.requestedAction()
        if (action) {
            this.perform(action)
        }
    }

    continue(): void {
        this.pendingOperations.release()
        this.resultState.set({ status: 'idle' })
    }

    private sendAction(action: NegotiationAction) {
        const id = this.negotiationId()
        const negotiation = this.negotiationState()
        const eventCount = negotiation.status === 'success' ? negotiation.value.events.length : 0
        this.requestedAction.set(action)
        this.hasNoChanges.set(false)
        return this.pendingOperations.send({ type: action, negotiationId: id, eventCount }, key =>
            this.negotiationsService.requestAction(action, id, key),
        )
    }

    private applyResult(state: AsyncState<NegotiationResult>): void {
        this.resultState.set(state)
        if (state.status === 'loading') {
            return
        }
        const negotiation = this.negotiationState()
        if (state.status === 'success' && negotiation.status === 'success') {
            const { status } = state.value
            this.negotiationState.set({
                status: 'success',
                value: { ...negotiation.value, status },
            })
        }
        this.load()
    }

    private applyLoad(state: AsyncState<Negotiation>): void {
        const hasData = this.negotiationState().status === 'success'
        if (state.status === 'success' || !hasData) {
            this.negotiationState.set(state)
        }
        if (state.status === 'loading') {
            return
        }
        this.hasFailedRefresh.set(state.status === 'error' && hasData)
        if (state.status === 'success') {
            this.resolvePendingAction(state.value)
        }
        this.isCheckRunning.set(false)
    }

    private resolvePendingAction({ id, events }: Negotiation): void {
        const operation = this.pendingOperations.find()
        const hasChanged =
            operation !== null &&
            'eventCount' in operation &&
            operation.negotiationId === id &&
            events.length > operation.eventCount
        if (hasChanged) {
            this.pendingOperations.finish()
        }
        if (this.isUnresolved() && !this.pendingOperations.findBlocking()) {
            this.resultState.set({ status: 'idle' })
        }
        this.hasNoChanges.update(
            isUnchanged => this.isUnresolved() && (isUnchanged || this.isCheckRunning()),
        )
    }
}
