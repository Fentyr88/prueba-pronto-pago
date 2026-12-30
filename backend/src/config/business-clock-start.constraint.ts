import { ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator'
import { REAL_TIME } from '../common/clock/clock.service'

const ZONED_DATE_TIME_PATTERN =
    /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/

const isExistingCalendarDate = (calendarDate: string): boolean => {
    const midnight = new Date(`${calendarDate}T00:00:00Z`)
    return !Number.isNaN(midnight.getTime()) && midnight.toISOString().startsWith(calendarDate)
}

@ValidatorConstraint({ name: 'businessClockStart' })
export class BusinessClockStartConstraint implements ValidatorConstraintInterface {
    validate(value: unknown): boolean {
        if (value === REAL_TIME) {
            return true
        }
        const calendarDate =
            typeof value === 'string' ? ZONED_DATE_TIME_PATTERN.exec(value)?.[1] : undefined
        return calendarDate !== undefined && isExistingCalendarDate(calendarDate)
    }

    defaultMessage(): string {
        return `$property must be an existing ISO 8601 date and time with time zone, or the word ${REAL_TIME}`
    }
}
