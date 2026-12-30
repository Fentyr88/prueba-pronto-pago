import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core'
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router'
import { SessionService, UserRole } from './core/session.service'

const NEGOTIATIONS_LINK = { path: '/negotiations', text: 'Negociaciones' }
const LINKS: Record<UserRole, { path: string; text: string }[]> = {
    SUPPLIER: [{ path: '/invoices', text: 'Facturas' }, NEGOTIATIONS_LINK],
    OPERATOR: [NEGOTIATIONS_LINK],
}

@Component({
    selector: 'app-root',
    imports: [RouterLink, RouterLinkActive, RouterOutlet],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (session.user(); as user) {
            <header class="page-header border-b border-line bg-surface">
                <div
                    class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-2"
                >
                    <div>
                        <p class="font-bold">Pronto pago</p>
                        <p class="text-sm break-all text-muted">{{ user.email }}</p>
                    </div>
                    <nav aria-label="Principal" class="flex">
                        @for (link of links(); track link.path) {
                            <a
                                class="inline-flex min-h-11 items-center px-3 font-semibold text-primary"
                                routerLinkActive="underline"
                                ariaCurrentWhenActive="page"
                                [routerLink]="link.path"
                            >
                                {{ link.text }}
                            </a>
                        }
                    </nav>
                    <button type="button" class="button-secondary" (click)="session.end('closed')">
                        Cerrar sesión
                    </button>
                </div>
            </header>
        }
        <main #main tabindex="-1" class="mx-auto max-w-4xl px-4 py-6 outline-none">
            <router-outlet (activate)="focusNewScreen(main)" />
        </main>
    `,
})
export class AppComponent {
    protected readonly session = inject(SessionService)
    private readonly router = inject(Router)

    protected readonly links = computed(() => {
        const user = this.session.user()
        return user ? LINKS[user.role] : []
    })

    protected focusNewScreen(main: HTMLElement): void {
        const isFirstScreen = this.router.lastSuccessfulNavigation() === null
        if (!isFirstScreen) {
            main.focus({ preventScroll: true })
        }
    }
}
