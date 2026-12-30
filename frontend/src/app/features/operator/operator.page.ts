import { ChangeDetectionStrategy, Component } from '@angular/core'

@Component({
    selector: 'app-operator-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <h1 class="mb-4 text-2xl font-bold">Operador</h1>
        <p class="rounded-md bg-notice-soft p-4">
            La lista de negociaciones aún no está disponible en esta pantalla.
        </p>
    `,
})
export class OperatorPage {}
