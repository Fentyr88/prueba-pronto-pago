import { ChangeDetectionStrategy, Component, inject, linkedSignal, signal } from '@angular/core'
import { toObservable, toSignal } from '@angular/core/rxjs-interop'
import { combineLatest, distinctUntilChanged, filter, forkJoin, map, switchMap } from 'rxjs'
import { AsyncState, toAsyncState } from '../../core/async-state'
import { LoadStatusComponent } from '../../shared/ui/load-status.component'
import { PaginationComponent } from '../../shared/ui/pagination.component'
import { QuoteRequestComponent } from '../negotiations/components/quote-request.component'
import { QuoteRequestStore } from '../negotiations/quote-request.store'
import { CreditLineComponent } from './components/credit-line.component'
import { InvoiceTableComponent } from './components/invoice-table.component'
import { CreditLine, InvoicePage } from './invoices.models'
import { InvoicesService } from './invoices.service'

const PAGE_SIZE = 20

@Component({
    selector: 'app-invoices-page',
    providers: [QuoteRequestStore],
    imports: [
        QuoteRequestComponent,
        LoadStatusComponent,
        PaginationComponent,
        CreditLineComponent,
        InvoiceTableComponent,
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <h1 class="mb-4 text-2xl font-bold">Facturas</h1>

        @let credit = creditLines();
        <app-load-status
            loadingText="Cargando cupo…"
            [state]="credit"
            (retry)="creditRequest.set({})"
        />
        @if (credit.status === 'success') {
            @for (creditLine of credit.value; track creditLine.payerId) {
                <app-credit-line [creditLine]="creditLine" />
            }
        }

        <p aria-live="polite" class="mb-2 font-semibold">
            {{ selectedIds().size }}
            {{ selectedIds().size === 1 ? 'factura seleccionada' : 'facturas seleccionadas' }}
        </p>

        <app-quote-request
            label="Cotizar"
            [state]="quoteRequest.state()"
            [invoiceCount]="selectedIds().size"
            (requested)="quoteRequest.request(selectedIds())"
        />

        @let list = invoices();
        <app-load-status
            loadingText="Cargando facturas…"
            [state]="list"
            (retry)="listRequest.set({ page: listRequest().page })"
        />
        @if (list.status === 'success') {
            @if (list.value.items.length > 0) {
                <app-invoice-table
                    [invoices]="list.value.items"
                    [selectedIds]="selectedIds()"
                    (toggled)="toggleInvoice($event)"
                />
            } @else {
                <p class="rounded-lg border border-line bg-surface p-4">No tienes facturas.</p>
            }
        }
        <app-pagination
            [page]="listRequest().page"
            [pageSize]="pageSize"
            [total]="total()"
            (pageChange)="listRequest.set({ page: $event })"
        />
    `,
})
export class InvoicesPage {
    private readonly invoicesService = inject(InvoicesService)

    protected readonly quoteRequest = inject(QuoteRequestStore)

    protected readonly pageSize = PAGE_SIZE
    protected readonly listRequest = signal({ page: 1 })
    protected readonly creditRequest = signal({})
    protected readonly selectedIds = signal<ReadonlySet<string>>(
        new Set(this.quoteRequest.interruptedInvoiceIds),
    )

    protected readonly invoices = toSignal(
        toObservable(this.listRequest).pipe(
            switchMap(({ page }) =>
                this.invoicesService.listInvoices(page, PAGE_SIZE).pipe(toAsyncState),
            ),
        ),
        { initialValue: { status: 'loading' } satisfies AsyncState<InvoicePage> },
    )

    protected readonly total = linkedSignal<AsyncState<InvoicePage>, number>({
        source: this.invoices,
        computation: (state, previous) =>
            state.status === 'success' ? state.value.total : (previous?.value ?? 0),
    })

    private readonly payerIds = toObservable(this.invoices).pipe(
        filter(state => state.status === 'success'),
        map(({ value }) => [...new Set(value.items.map(invoice => invoice.payerId))]),
        filter(payerIds => payerIds.length > 0),
        distinctUntilChanged((previous, current) => previous.join() === current.join()),
    )

    protected readonly creditLines = toSignal(
        combineLatest([this.payerIds, toObservable(this.creditRequest)]).pipe(
            switchMap(([payerIds]) =>
                forkJoin(payerIds.map(id => this.invoicesService.getCreditLine(id))).pipe(
                    toAsyncState,
                ),
            ),
        ),
        { initialValue: { status: 'idle' } satisfies AsyncState<CreditLine[]> },
    )

    protected toggleInvoice(invoiceId: string): void {
        this.quoteRequest.reset()
        this.selectedIds.update(selectedIds => {
            const updatedIds = new Set(selectedIds)
            if (!updatedIds.delete(invoiceId)) {
                updatedIds.add(invoiceId)
            }
            return updatedIds
        })
    }
}
