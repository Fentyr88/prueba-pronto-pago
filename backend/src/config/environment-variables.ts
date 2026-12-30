import { Transform } from 'class-transformer'
import { IsInt, Matches, Max, Min, Validate } from 'class-validator'
import { BusinessClockStartConstraint } from './business-clock-start.constraint'
import { DatabaseUrlConstraint } from './database-url.constraint'

const ORIGIN_PATTERN = /^https?:\/\/[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?(?::\d{1,5})?$/
const INTEGER_PATTERN = /^\d{1,9}$/
const MAX_PORT = 65_535
const MAX_CONNECTION_LIMIT = 50
const MAX_POOL_TIMEOUT_SECONDS = 60
const MAX_CONNECT_TIMEOUT_SECONDS = 60

const ToInteger = (): PropertyDecorator =>
    Transform(({ value }: { value: unknown }) =>
        typeof value === 'string' && INTEGER_PATTERN.test(value) ? Number(value) : value,
    )

const IsIntegerBetween = (minimum: number, maximum: number): PropertyDecorator => {
    const message = `$property must be an integer between ${minimum} and ${maximum}`
    return (target, property) => {
        ToInteger()(target, property)
        IsInt({ message })(target, property)
        Min(minimum, { message })(target, property)
        Max(maximum, { message })(target, property)
    }
}

export class EnvironmentVariables {
    @Validate(DatabaseUrlConstraint)
    DATABASE_URL!: string

    @Validate(BusinessClockStartConstraint)
    BUSINESS_CLOCK_START!: string

    @Matches(ORIGIN_PATTERN, {
        message: '$property must be one origin: scheme, host and optional port, without a path',
    })
    CORS_ORIGIN!: string

    @IsIntegerBetween(1, MAX_PORT)
    PORT: number = 3000

    @IsIntegerBetween(1, MAX_CONNECTION_LIMIT)
    DATABASE_CONNECTION_LIMIT: number = 10

    @IsIntegerBetween(1, MAX_POOL_TIMEOUT_SECONDS)
    DATABASE_POOL_TIMEOUT_SECONDS: number = 2

    @IsIntegerBetween(1, MAX_CONNECT_TIMEOUT_SECONDS)
    DATABASE_CONNECT_TIMEOUT_SECONDS: number = 3
}
