import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { countDown } from './quote-countdown'

beforeEach(() => {
    vi.useFakeTimers()
})

afterEach(() => {
    vi.useRealTimers()
})

it('countDown_whenBrowserDateChanges_onlyDependsOnElapsedTime', () => {
    const values: number[] = []
    countDown(3).subscribe(seconds => values.push(seconds))

    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    vi.advanceTimersByTime(10_000)

    expect(values).toEqual([3, 2, 1, 0])
})
