import {
    ChangeDetectionStrategy,
    Component,
    computed,
    ElementRef,
    inject,
    input,
    signal,
    viewChild,
} from '@angular/core'
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop'
import { RouterLink } from '@angular/router'
import { SessionService } from '../../core/session.service'
import { LoadStatusComponent } from '../../shared/ui/load-status.component'
import { ConfirmDialogComponent } from './components/confirm-dialog.component'
import { OperationErrorComponent } from './components/operation-error.component'
import { QuoteBreakdownComponent } from './components/quote-breakdown.component'
import { StatusBadgeComponent } from './components/status-badge.component'
import { TimelineComponent } from './components/timeline.component'
import { UnresolvedOperationComponent } from './components/unresolved-operation.component'
import { isLive } from './negotiation-refresh'
import {
    ACTION_LABELS,
    CONFIRMATION_TEXTS,
    getUnchangedText,
    getUnresolvedText,
    STATUS_TEXTS,
} from './negotiation-texts'
import { NegotiationStore } from './negotiation.store'
import { NegotiationAction } from './negotiations.models'

@Component({
    selector: 'app-negotiation-detail-page',
    imports: [
        RouterLink,
        LoadStatusComponent,
        ConfirmDialogComponent,
        OperationErrorComponent,
        QuoteBreakdownComponent,
        StatusBadgeComponent,
        TimelineComponent,
        UnresolvedOperationComponent,
    ],
    providers: [NegotiationStore],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './negotiation-detail.page.html',
})
export class NegotiationDetailPage {
    readonly id = input.required<string>()

    protected readonly store = inject(NegotiationStore)
    private readonly session = inject(SessionService)
    private readonly title = viewChild.required<ElementRef<HTMLElement>>('title')

    protected readonly statusTexts = STATUS_TEXTS
    protected readonly actionLabels = ACTION_LABELS
    protected readonly confirmationTexts = CONFIRMATION_TEXTS
    protected readonly actionToConfirm = signal<'cancel' | 'close' | null>(null)
    protected readonly isSupplier = computed(() => this.session.user()?.role === 'SUPPLIER')
    protected readonly isUpdating = computed(() => isLive(this.store.status()))

    protected readonly actions = computed<NegotiationAction[]>(() => {
        const status = this.store.status()
        if (this.isSupplier()) {
            return status === 'CONFIRMED' ? ['cancel'] : []
        }
        return status === 'DISBURSEMENT_FAILED' ? ['retry', 'close'] : []
    })

    protected readonly unresolvedText = computed(() => {
        const result = this.store.result()
        const action = this.store.action()
        if (!this.store.isUnresolved() || result.status !== 'error' || !action) {
            return null
        }
        return this.store.isUnchanged()
            ? getUnchangedText(action)
            : getUnresolvedText(action, result.error)
    })

    protected readonly announcement = computed(() => {
        const unresolvedText = this.unresolvedText()
        const status = this.store.status()
        if (this.store.result().status === 'loading') {
            return 'Enviando…'
        }
        if (unresolvedText) {
            return `${unresolvedText.title}.`
        }
        return status ? `Estado: ${STATUS_TEXTS[status].title}.` : ''
    })

    constructor() {
        toObservable(this.id)
            .pipe(takeUntilDestroyed())
            .subscribe(id => this.store.open(id))
    }

    protected requestAction(action: NegotiationAction): void {
        if (action === 'retry') {
            this.perform(action)
        } else {
            this.actionToConfirm.set(action)
        }
    }

    protected closeDialog(action: NegotiationAction, isConfirmed: boolean): void {
        this.actionToConfirm.set(null)
        if (isConfirmed) {
            this.perform(action)
        }
    }

    private perform(action: NegotiationAction): void {
        this.store.perform(action)
        this.title().nativeElement.focus()
    }
}
