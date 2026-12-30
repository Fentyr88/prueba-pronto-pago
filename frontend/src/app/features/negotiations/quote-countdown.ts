import { distinctUntilChanged, map, Observable, takeWhile, timer } from 'rxjs'

const CHECK_INTERVAL_MILLISECONDS = 250

export const countDown = (remainingSeconds: number): Observable<number> => {
    const startedAt = performance.now()
    return timer(0, CHECK_INTERVAL_MILLISECONDS).pipe(
        map(() => Math.floor((performance.now() - startedAt) / 1000)),
        map(elapsedSeconds => Math.max(0, remainingSeconds - elapsedSeconds)),
        distinctUntilChanged(),
        takeWhile(seconds => seconds > 0, true),
    )
}
