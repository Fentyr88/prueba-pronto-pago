import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core'

@Component({
    selector: 'app-pagination',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (totalPages() > 1) {
            <nav aria-label="Páginas" class="mt-4 flex items-center justify-between gap-2">
                <button
                    type="button"
                    class="button-secondary"
                    [disabled]="page() <= 1"
                    (click)="pageChange.emit(page() - 1)"
                >
                    Anterior
                </button>
                <span aria-live="polite">Página {{ page() }} de {{ totalPages() }}</span>
                <button
                    type="button"
                    class="button-secondary"
                    [disabled]="page() >= totalPages()"
                    (click)="pageChange.emit(page() + 1)"
                >
                    Siguiente
                </button>
            </nav>
        }
    `,
})
export class PaginationComponent {
    readonly page = input.required<number>()
    readonly pageSize = input.required<number>()
    readonly total = input.required<number>()
    readonly pageChange = output<number>()

    protected readonly totalPages = computed(() => Math.ceil(this.total() / this.pageSize()))
}
