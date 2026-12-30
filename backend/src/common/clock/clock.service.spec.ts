import { ClockService } from './clock.service'

const REAL_START = new Date('2026-12-29T20:00:00Z')

describe('ClockService', () => {
    beforeEach(() => jest.useFakeTimers({ now: REAL_START }))

    afterEach(() => jest.useRealTimers())

    it('now_whenStartIsConfigured_beginsThere', () => {
        const clock = new ClockService('2026-03-02T10:00:00-05:00')

        const now = clock.now()

        expect(now.toISOString()).toBe('2026-03-02T15:00:00.000Z')
    })

    it('now_whenTimePasses_advancesTheSameAmount', () => {
        const clock = new ClockService('2026-03-02T10:00:00-05:00')

        jest.advanceTimersByTime(15 * 60 * 1000)

        expect(clock.now().toISOString()).toBe('2026-03-02T15:15:00.000Z')
    })

    it('now_whenRealTimeIsRequested_matchesTheSystemClock', () => {
        const clock = new ClockService('real')

        jest.advanceTimersByTime(1_500)

        expect(clock.now().toISOString()).toBe('2026-12-29T20:00:01.500Z')
    })
})
