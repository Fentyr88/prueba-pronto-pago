import { catchError, map, Observable, of, startWith } from 'rxjs'
import { ApiError } from './api-error'

export type AsyncState<T> =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'success'; value: T }
    | { status: 'error'; error: ApiError }

export const toAsyncState = <T>(source: Observable<T>): Observable<AsyncState<T>> =>
    source.pipe(
        map((value): AsyncState<T> => ({ status: 'success', value })),
        startWith<AsyncState<T>>({ status: 'loading' }),
        catchError((error: ApiError) => of<AsyncState<T>>({ status: 'error', error })),
    )
