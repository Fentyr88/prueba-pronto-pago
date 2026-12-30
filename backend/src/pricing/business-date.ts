export type CalendarDate = string

const BUSINESS_TIME_ZONE = 'America/Bogota'
const BUSINESS_UTC_OFFSET = '-05:00'
const QUOTE_LIFETIME_MILLISECONDS = 15 * 60 * 1000
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000
const SUNDAY = 0
const SATURDAY = 6

const businessDateFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
})

const toUtcMidnight = (date: CalendarDate): Date => new Date(`${date}T00:00:00.000Z`)

const getNextCalendarDate = (date: CalendarDate): CalendarDate =>
    toCalendarDate(new Date(toUtcMidnight(date).getTime() + MILLISECONDS_PER_DAY))

const isBusinessDay = (date: CalendarDate, holidays: readonly CalendarDate[]): boolean => {
    const weekday = toUtcMidnight(date).getUTCDay()
    return weekday !== SATURDAY && weekday !== SUNDAY && !holidays.includes(date)
}

export const toCalendarDate = (date: Date): CalendarDate => date.toISOString().slice(0, 10)

export const toBusinessDate = (instant: Date): CalendarDate => {
    const parts = businessDateFormat.formatToParts(instant)
    const findPart = (type: Intl.DateTimeFormatPartTypes): string =>
        parts.find(part => part.type === type)?.value ?? ''
    return `${findPart('year')}-${findPart('month')}-${findPart('day')}`
}

export const getValueDate = (
    businessDate: CalendarDate,
    holidays: readonly CalendarDate[],
): CalendarDate => {
    let valueDate = businessDate
    while (!isBusinessDay(valueDate, holidays)) {
        valueDate = getNextCalendarDate(valueDate)
    }
    return valueDate
}

export const getQuoteExpiry = (quotedAt: Date, valueDate: CalendarDate): Date => {
    const endOfValueDate = new Date(
        `${getNextCalendarDate(valueDate)}T00:00:00${BUSINESS_UTC_OFFSET}`,
    )
    return new Date(
        Math.min(quotedAt.getTime() + QUOTE_LIFETIME_MILLISECONDS, endOfValueDate.getTime()),
    )
}

export const calculateTermDays = (valueDate: CalendarDate, dueDate: CalendarDate): number =>
    (toUtcMidnight(dueDate).getTime() - toUtcMidnight(valueDate).getTime()) / MILLISECONDS_PER_DAY
