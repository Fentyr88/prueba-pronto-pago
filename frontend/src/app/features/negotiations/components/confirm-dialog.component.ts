import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    input,
    output,
    viewChild,
} from '@angular/core'
import { StatusText } from '../negotiation-texts'

const CONFIRMED = 'confirmed'

@Component({
    selector: 'app-confirm-dialog',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <dialog
            #dialog
            aria-labelledby="dialog-title"
            aria-describedby="dialog-message"
            class="m-auto max-w-sm rounded-lg border border-line bg-surface p-4 text-ink backdrop:bg-ink/50"
            (close)="closed.emit(dialog.returnValue === confirmedValue)"
        >
            <h2 id="dialog-title" class="font-bold">{{ text().title }}</h2>
            <p id="dialog-message" class="my-3">{{ text().message }}</p>
            <form method="dialog" class="flex flex-wrap gap-3">
                <button type="submit" class="button-secondary">Volver</button>
                <button type="submit" class="button-primary" [value]="confirmedValue">
                    {{ confirmLabel() }}
                </button>
            </form>
        </dialog>
    `,
})
export class ConfirmDialogComponent {
    readonly text = input.required<StatusText>()
    readonly confirmLabel = input.required<string>()
    readonly closed = output<boolean>()

    protected readonly confirmedValue = CONFIRMED
    private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog')

    constructor() {
        afterNextRender(() => this.dialog().nativeElement.showModal())
    }
}
