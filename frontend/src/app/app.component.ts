import { ChangeDetectionStrategy, Component, inject } from '@angular/core'
import { RouterOutlet } from '@angular/router'
import { SessionService } from './core/session.service'

@Component({
    selector: 'app-root',
    imports: [RouterOutlet],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (session.user(); as user) {
            <header class="border-b border-line bg-surface">
                <div
                    class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-2"
                >
                    <div>
                        <p class="font-bold">Pronto pago</p>
                        <p class="text-sm break-all text-muted">{{ user.email }}</p>
                    </div>
                    <button type="button" class="button-secondary" (click)="session.end('closed')">
                        Cerrar sesión
                    </button>
                </div>
            </header>
        }
        <main class="mx-auto max-w-4xl px-4 py-6">
            <router-outlet />
        </main>
    `,
})
export class AppComponent {
    protected readonly session = inject(SessionService)
}
