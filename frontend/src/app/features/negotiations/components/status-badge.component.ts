import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core'
import { STATUS_TEXTS } from '../negotiation-texts'
import { NegotiationStatus } from '../negotiations.models'

@Component({
    selector: 'app-status-badge',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <span
            class="inline-block rounded-full border border-control px-3 py-1 text-sm font-semibold"
            [class.bg-danger-soft]="status() === 'DISBURSEMENT_FAILED'"
            >{{ text() }}</span
        >
    `,
})
export class StatusBadgeComponent {
    readonly status = input.required<NegotiationStatus>()

    protected readonly text = computed(() => STATUS_TEXTS[this.status()].title)
}
