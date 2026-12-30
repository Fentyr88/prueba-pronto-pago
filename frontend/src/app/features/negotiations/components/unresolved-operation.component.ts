import { ChangeDetectionStrategy, Component, input, output } from '@angular/core'
import { StatusText } from '../negotiation-texts'

@Component({
    selector: 'app-unresolved-operation',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <section
            aria-labelledby="unresolved-title"
            class="mb-4 rounded-lg border border-line bg-notice-soft p-4"
        >
            <h2 id="unresolved-title" class="font-bold">{{ text().title }}</h2>
            <p class="my-2">{{ text().message }}</p>
            <div class="flex flex-wrap gap-3">
                <button type="button" class="button-primary" (click)="checked.emit()">
                    {{ isUnchanged() ? 'Consultar otra vez' : 'Consultar el estado' }}
                </button>
                <button type="button" class="button-secondary" (click)="repeated.emit()">
                    Reintentar con la misma clave
                </button>
                @if (isUnchanged()) {
                    <button type="button" class="button-secondary" (click)="continued.emit()">
                        Seguir
                    </button>
                }
            </div>
        </section>
    `,
})
export class UnresolvedOperationComponent {
    readonly text = input.required<StatusText>()
    readonly isUnchanged = input.required<boolean>()
    readonly checked = output()
    readonly repeated = output()
    readonly continued = output()
}
