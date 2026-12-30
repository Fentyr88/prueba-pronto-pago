import { CurrencyPipe, DatePipe, PercentPipe } from '@angular/common'
import { ChangeDetectionStrategy, Component, input } from '@angular/core'
import { Quote } from '../negotiations.models'

@Component({
    selector: 'app-quote-breakdown',
    imports: [CurrencyPipe, DatePipe, PercentPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './quote-breakdown.component.html',
})
export class QuoteBreakdownComponent {
    readonly quote = input.required<Quote>()
}
