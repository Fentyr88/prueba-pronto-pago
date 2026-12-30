import {
    distinctUntilChanged,
    EMPTY,
    fromEvent,
    map,
    MonoTypeOperatorFunction,
    NEVER,
    Observable,
    repeat,
    startWith,
    switchMap,
    take,
    timer,
} from 'rxjs'
import { NegotiationStatus } from './negotiations.models'

const REFRESH_INTERVAL_MILLISECONDS = 2000
const LIVE_STATUSES: (NegotiationStatus | null)[] = ['CONFIRMED', 'DISBURSING']

export const isLive = (status: NegotiationStatus | null): boolean => LIVE_STATUSES.includes(status)

const waitForNextRefresh = (): Observable<unknown> =>
    fromEvent(document, 'visibilitychange').pipe(
        startWith(null),
        map(() => document.hidden),
        distinctUntilChanged(),
        switchMap((isHidden, changes) =>
            isHidden ? NEVER : timer(changes === 0 ? REFRESH_INTERVAL_MILLISECONDS : 0),
        ),
        take(1),
    )

export const repeatWhileLive = <T>(
    getStatus: () => NegotiationStatus | null,
): MonoTypeOperatorFunction<T> =>
    repeat({ delay: () => (isLive(getStatus()) ? waitForNextRefresh() : EMPTY) })
