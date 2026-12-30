import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core'
import { ApiError, isUnresolved } from '../../../core/api-error'
import { AsyncState } from '../../../core/async-state'
import { OperationErrorComponent } from './operation-error.component'

const MAX_INVOICES = 50

@Component({
    selector: 'app-quote-request',
    imports: [OperationErrorComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <p aria-live="polite" class="text-danger">
            @if (excessInvoices() > 0) {
                Puedes cotizar máximo {{ maxInvoices }} facturas. Quita {{ excessInvoices() }}.
            }
        </p>
        @if (hasUnknownResult()) {
            <p role="alert" class="my-3 rounded-md bg-notice-soft p-4">
                No sabemos si se creó la cotización. Reintenta: no se creará dos veces.
            </p>
        } @else if (error(); as rejectedError) {
            <app-operation-error [error]="rejectedError" />
        }
        <button
            type="button"
            class="button-primary my-3"
            [disabled]="invoiceCount() === 0 || excessInvoices() > 0"
            [attr.aria-disabled]="state().status === 'loading'"
            (click)="requested.emit()"
        >
            {{ buttonText() }}
        </button>
    `,
})
export class QuoteRequestComponent {
    readonly state = input.required<AsyncState<unknown>>()
    readonly invoiceCount = input.required<number>()
    readonly label = input.required<string>()
    readonly requested = output()

    protected readonly maxInvoices = MAX_INVOICES
    protected readonly excessInvoices = computed(() =>
        Math.max(0, this.invoiceCount() - MAX_INVOICES),
    )
    protected readonly error = computed<ApiError | null>(() => {
        const state = this.state()
        return state.status === 'error' ? state.error : null
    })
    protected readonly hasUnknownResult = computed(() => {
        const error = this.error()
        return error !== null && isUnresolved(error)
    })
    protected readonly buttonText = computed(() => {
        if (this.state().status === 'loading') {
            return 'Cotizando…'
        }
        return this.hasUnknownResult() ? 'Reintentar' : this.label()
    })
}
