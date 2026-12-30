import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core'
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop'
import { RouterLink } from '@angular/router'
import { UNKNOWN_RESULT } from '../../core/api-error'
import { LoadStatusComponent } from '../../shared/ui/load-status.component'
import { CreditLineComponent } from '../invoices/components/credit-line.component'
import { OperationErrorComponent } from './components/operation-error.component'
import { QuoteBreakdownComponent } from './components/quote-breakdown.component'
import { QuoteRequestComponent } from './components/quote-request.component'
import { UnresolvedOperationComponent } from './components/unresolved-operation.component'
import { getUnchangedText, getUnresolvedText, STATUS_TEXTS } from './negotiation-texts'
import { QuoteRequestStore } from './quote-request.store'
import { QuoteStore } from './quote.store'

const LAST_MINUTE_SECONDS = 60

@Component({
    selector: 'app-quote-page',
    imports: [
        RouterLink,
        LoadStatusComponent,
        CreditLineComponent,
        OperationErrorComponent,
        QuoteBreakdownComponent,
        QuoteRequestComponent,
        UnresolvedOperationComponent,
    ],
    providers: [QuoteStore, QuoteRequestStore],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './quote.page.html',
})
export class QuotePage {
    readonly id = input.required<string>()

    protected readonly store = inject(QuoteStore)
    protected readonly quoteRequest = inject(QuoteRequestStore)

    protected readonly unresolvedText = computed(() => {
        const confirmation = this.store.confirmation()
        if (this.store.isUnchanged()) {
            return getUnchangedText('confirm')
        }
        return getUnresolvedText(
            'confirm',
            confirmation.status === 'error' ? confirmation.error : UNKNOWN_RESULT,
        )
    })

    protected readonly result = computed(() => {
        const quote = this.store.quote()
        const status = quote.status === 'success' ? quote.value.status : 'CONFIRMED'
        const { title, message } = STATUS_TEXTS[status === 'QUOTED' ? 'CONFIRMED' : status]
        const hasEnded = status === 'CANCELLED' || status === 'CLOSED'
        return { title: `Negociación ${hasEnded ? title.toLowerCase() : 'confirmada'}`, message }
    })

    protected readonly remainingTime = computed(() => {
        const seconds = this.store.remainingSeconds() ?? 0
        return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    })

    protected readonly announcement = computed(() => {
        if (this.store.confirmation().status === 'loading') {
            return 'Confirmando…'
        }
        switch (this.store.view()) {
            case 'unresolved':
                return `${this.unresolvedText().title}.`
            case 'finished':
                return `${this.result().title}.`
            case 'expired':
                return 'La cotización venció.'
            case 'open':
                return this.getOpenAnnouncement()
            default:
                return ''
        }
    })

    constructor() {
        toObservable(this.id)
            .pipe(takeUntilDestroyed())
            .subscribe(id => this.store.open(id))
    }

    protected requestSameInvoices(): void {
        const quote = this.store.quote()
        if (quote.status === 'success') {
            this.quoteRequest.request(quote.value.invoices.map(invoice => invoice.invoiceId))
        }
    }

    private getOpenAnnouncement(): string {
        const seconds = this.store.remainingSeconds()
        return seconds !== null && seconds <= LAST_MINUTE_SECONDS
            ? 'Queda menos de un minuto para confirmar.'
            : ''
    }
}
