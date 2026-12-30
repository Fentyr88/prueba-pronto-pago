import { CurrencyPipe, DatePipe } from '@angular/common'
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
    signal,
} from '@angular/core'
import { toObservable, toSignal } from '@angular/core/rxjs-interop'
import { Router, RouterLink } from '@angular/router'
import { switchMap } from 'rxjs'
import { AsyncState, toAsyncState } from '../../core/async-state'
import { SessionService } from '../../core/session.service'
import { LoadStatusComponent } from '../../shared/ui/load-status.component'
import { PaginationComponent } from '../../shared/ui/pagination.component'
import { BUSINESS_UTC_OFFSET } from './business-time'
import { StatusBadgeComponent } from './components/status-badge.component'
import { STATUS_TEXTS } from './negotiation-texts'
import { NegotiationPage, NegotiationStatus } from './negotiations.models'
import { NegotiationsService } from './negotiations.service'

const PAGE_SIZE = 20
const STATUSES = Object.keys(STATUS_TEXTS) as NegotiationStatus[]

@Component({
    selector: 'app-negotiation-list-page',
    imports: [
        CurrencyPipe,
        DatePipe,
        RouterLink,
        LoadStatusComponent,
        PaginationComponent,
        StatusBadgeComponent,
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './negotiation-list.page.html',
})
export class NegotiationListPage {
    readonly page = input<string>()
    readonly status = input<string>()

    private readonly negotiationsService = inject(NegotiationsService)
    private readonly router = inject(Router)
    private readonly session = inject(SessionService)

    protected readonly pageSize = PAGE_SIZE
    protected readonly statuses = STATUSES
    protected readonly statusTexts = STATUS_TEXTS
    protected readonly businessUtcOffset = BUSINESS_UTC_OFFSET
    protected readonly isOperator = computed(() => this.session.user()?.role === 'OPERATOR')
    protected readonly retries = signal(0)

    protected readonly currentPage = computed(() => {
        const page = Number(this.page())
        return Number.isInteger(page) && page > 0 ? page : 1
    })
    protected readonly currentStatus = computed(() =>
        this.isOperator() ? STATUSES.find(status => status === this.status()) : undefined,
    )

    private readonly query = computed(() => ({
        page: this.currentPage(),
        pageSize: PAGE_SIZE,
        status: this.currentStatus(),
        retry: this.retries(),
    }))

    protected readonly negotiations = toSignal(
        toObservable(this.query).pipe(
            switchMap(({ page, pageSize, status }) =>
                this.negotiationsService
                    .listNegotiations({ page, pageSize, status })
                    .pipe(toAsyncState),
            ),
        ),
        { initialValue: { status: 'loading' } satisfies AsyncState<NegotiationPage> },
    )

    protected readonly total = linkedSignal<AsyncState<NegotiationPage>, number>({
        source: this.negotiations,
        computation: (state, previous) =>
            state.status === 'success' ? state.value.total : (previous?.value ?? 0),
    })

    protected filterByStatus(status: string): void {
        void this.router.navigate([], { queryParams: { status: status || null } })
    }

    protected openPage(page: number): void {
        void this.router.navigate([], { queryParams: { page }, queryParamsHandling: 'merge' })
    }
}
