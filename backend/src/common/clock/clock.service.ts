export const REAL_TIME = 'real'

export class ClockService {
    private readonly offsetMilliseconds: number

    constructor(businessClockStart: string) {
        this.offsetMilliseconds =
            businessClockStart === REAL_TIME
                ? 0
                : new Date(businessClockStart).getTime() - Date.now()
    }

    now(): Date {
        return new Date(Date.now() + this.offsetMilliseconds)
    }
}
