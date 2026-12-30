import { DatePipe } from '@angular/common'
import { ChangeDetectionStrategy, Component, input } from '@angular/core'
import { BUSINESS_UTC_OFFSET } from '../business-time'
import { getEventAuthor, getEventText } from '../negotiation-texts'
import { TimelineEvent } from '../negotiations.models'

@Component({
    selector: 'app-timeline',
    imports: [DatePipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <ol aria-labelledby="timeline-title" class="border-l-2 border-line pl-4">
            @for (event of events(); track $index) {
                <li class="mb-4">
                    <p>{{ getEventText(event) }}</p>
                    <p class="text-sm text-muted">
                        {{ getEventAuthor(event) }} ·
                        <time [attr.datetime]="event.occurredAt">{{
                            event.occurredAt | date: 'dd/MM/yyyy, HH:mm:ss' : businessUtcOffset
                        }}</time>
                    </p>
                </li>
            }
        </ol>
    `,
})
export class TimelineComponent {
    readonly events = input.required<TimelineEvent[]>()

    protected readonly businessUtcOffset = BUSINESS_UTC_OFFSET
    protected readonly getEventText = getEventText
    protected readonly getEventAuthor = getEventAuthor
}
