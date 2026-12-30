import { ChangeDetectionStrategy, Component, input, output } from '@angular/core'
import { getErrorMessage } from '../../core/api-error'
import { AsyncState } from '../../core/async-state'

@Component({
    selector: 'app-load-status',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @let current = state();
        @if (current.status === 'loading') {
            <p role="status" class="py-4 text-muted">{{ loadingText() }}</p>
        } @else if (current.status === 'error') {
            <div role="alert" class="rounded-md bg-danger-soft p-4">
                <p class="text-danger">{{ getErrorMessage(current.error) }}</p>
                @if (current.error.correlationId) {
                    <p class="text-sm break-all">Referencia: {{ current.error.correlationId }}</p>
                }
                <button type="button" class="button-secondary mt-3" (click)="retry.emit()">
                    Reintentar
                </button>
            </div>
        }
    `,
})
export class LoadStatusComponent {
    readonly state = input.required<AsyncState<unknown>>()
    readonly loadingText = input.required<string>()
    readonly retry = output()

    protected readonly getErrorMessage = getErrorMessage
}
