import { CurrencyPipe, DatePipe } from '@angular/common'
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core'
import { INELIGIBILITY_MESSAGES } from '../ineligibility-messages'
import { Invoice } from '../invoices.models'

@Component({
    selector: 'app-invoice-table',
    imports: [CurrencyPipe, DatePipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './invoice-table.component.html',
})
export class InvoiceTableComponent {
    readonly invoices = input.required<Invoice[]>()
    readonly selectedIds = input.required<ReadonlySet<string>>()
    readonly toggled = output<string>()

    protected readonly messages = INELIGIBILITY_MESSAGES
}
