import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core'
import { ApiError, getErrorMessage } from '../../../core/api-error'
import { getRejections } from '../negotiations.models'
import { REJECTION_MESSAGES } from '../rejection-messages'

@Component({
    selector: 'app-operation-error',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div role="alert" class="my-3 rounded-md bg-danger-soft p-4">
            <p class="text-danger">{{ message() }}</p>
            @if (rejections().length > 0) {
                <ul class="mt-2">
                    @for (rejection of rejections(); track rejection.invoiceId) {
                        <li>
                            <strong>{{ rejection.invoiceId }}</strong>:
                            {{ reasonMessages[rejection.reason] }}
                        </li>
                    }
                </ul>
            }
        </div>
    `,
})
export class OperationErrorComponent {
    readonly error = input.required<ApiError>()

    protected readonly reasonMessages = REJECTION_MESSAGES
    protected readonly message = computed(() => getErrorMessage(this.error()))
    protected readonly rejections = computed(() => getRejections(this.error()))
}
