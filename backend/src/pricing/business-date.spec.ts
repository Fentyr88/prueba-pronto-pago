import { calculateTermDays, getValueDate, toBusinessDate, getQuoteExpiry } from './business-date'

const ANNEX_A_HOLIDAYS = ['2026-03-09', '2026-05-01']

describe('test machine', () => {
    it('timeZone_whenUnitTestsRun_isNotTheBusinessOne', () => {
        const { timeZone } = Intl.DateTimeFormat().resolvedOptions()

        expect(timeZone).toBe('Asia/Tokyo')
        expect(new Date('2026-03-02T23:59:59-05:00').getDate()).toBe(3)
    })
})

describe('toBusinessDate', () => {
    it.each([
        ['2026-03-02T23:59:59.999-05:00', '2026-03-02'],
        ['2026-03-03T00:00:00.000-05:00', '2026-03-03'],
        ['2026-03-03T04:59:59.999Z', '2026-03-02'],
        ['2026-03-03T05:00:00.000Z', '2026-03-03'],
        ['2027-01-01T04:59:59.999Z', '2026-12-31'],
    ])('toBusinessDate_whenInstantIs_%s_returns_%s', (instant, expected) => {
        const businessDate = toBusinessDate(new Date(instant))

        expect(businessDate).toBe(expected)
    })
})

describe('getValueDate', () => {
    it.each([
        ['Monday', '2026-03-02', '2026-03-02'],
        ['FridayBeforeHolidayWeekend', '2026-03-06', '2026-03-06'],
        ['SaturdayBeforeHoliday', '2026-03-07', '2026-03-10'],
        ['SundayBeforeHoliday', '2026-03-08', '2026-03-10'],
        ['MondayHoliday', '2026-03-09', '2026-03-10'],
        ['FridayHoliday', '2026-05-01', '2026-05-04'],
    ])('getValueDate_when_%s_returnsBusinessDay', (_day, businessDate, expected) => {
        const valueDate = getValueDate(businessDate, ANNEX_A_HOLIDAYS)

        expect(valueDate).toBe(expected)
    })

    it('getValueDate_whenHolidaysAreEmpty_treatsMondayAsBusinessDay', () => {
        const valueDate = getValueDate('2026-03-09', [])

        expect(valueDate).toBe('2026-03-09')
    })
})

describe('calculateTermDays', () => {
    it.each([
        ['2026-03-02', '2026-03-02', 0],
        ['2026-03-02', '2026-03-01', -1],
        ['2028-02-28', '2028-03-01', 2],
        ['2026-02-28', '2026-03-01', 1],
        ['2026-12-31', '2027-01-01', 1],
    ])('calculateTermDays_from_%s_to_%s_countsCalendarDays', (valueDate, dueDate, expected) => {
        const termDays = calculateTermDays(valueDate, dueDate)

        expect(termDays).toBe(expected)
    })
})

describe('getQuoteExpiry', () => {
    it.each([
        ['2026-03-02T10:00:00-05:00', '2026-03-02', '2026-03-02T10:15:00-05:00'],
        ['2026-03-02T23:45:00-05:00', '2026-03-02', '2026-03-03T00:00:00-05:00'],
        ['2026-03-02T23:59:00-05:00', '2026-03-02', '2026-03-03T00:00:00-05:00'],
        ['2026-03-07T23:59:00-05:00', '2026-03-10', '2026-03-08T00:14:00-05:00'],
    ])('getQuoteExpiry_whenQuotedAt_%s_for_%s_is_%s', (quotedAt, valueDate, expected) => {
        const expiresAt = getQuoteExpiry(new Date(quotedAt), valueDate)

        expect(expiresAt).toEqual(new Date(expected))
    })
})
