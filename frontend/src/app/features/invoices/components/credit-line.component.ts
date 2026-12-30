import { CurrencyPipe } from '@angular/common'
import { ChangeDetectionStrategy, Component, input } from '@angular/core'
import { CreditLine } from '../invoices.models'

@Component({
    selector: 'app-credit-line',
    imports: [CurrencyPipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @let line = creditLine();
        <section
            class="mb-4 rounded-lg border border-line bg-surface p-4"
            [attr.aria-labelledby]="'credit-' + line.payerId"
        >
            <h2 class="mb-2 font-bold" [id]="'credit-' + line.payerId">
                Cupo del pagador {{ line.payerId }}
            </h2>
            <dl class="grid grid-cols-2 gap-3 md:grid-cols-4">
                <div>
                    <dt class="text-sm text-muted">Límite</dt>
                    <dd>{{ line.limitAmount | currency: 'USD' : 'code' }}</dd>
                </div>
                <div>
                    <dt class="text-sm text-muted">Reservado</dt>
                    <dd>{{ line.reservedAmount | currency: 'USD' : 'code' }}</dd>
                </div>
                <div>
                    <dt class="text-sm text-muted">Utilizado</dt>
                    <dd>{{ line.usedAmount | currency: 'USD' : 'code' }}</dd>
                </div>
                <div>
                    <dt class="text-sm text-muted">Disponible</dt>
                    <dd class="font-bold">
                        {{ line.availableAmount | currency: 'USD' : 'code' }}
                    </dd>
                </div>
            </dl>
        </section>
    `,
})
export class CreditLineComponent {
    readonly creditLine = input.required<CreditLine>()
}
