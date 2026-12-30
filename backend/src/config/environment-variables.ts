import { Transform } from 'class-transformer'
import { IsIn, IsInt, Matches, Max, Min, MinLength, Validate } from 'class-validator'
import { BusinessClockStartConstraint } from './business-clock-start.constraint'
import { DatabaseUrlConstraint } from './database-url.constraint'

const ORIGIN_PATTERN = /^https?:\/\/[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?(?::\d{1,5})?$/
const INTEGER_PATTERN = /^\d{1,9}$/
const MAX_PORT = 65_535
const MAX_CONNECTION_LIMIT = 50
const MAX_POOL_TIMEOUT_SECONDS = 60
const MAX_CONNECT_TIMEOUT_SECONDS = 60
const MIN_JWT_SECRET_LENGTH = 32
const MAX_REQUESTS_PER_MINUTE = 100_000
const MAX_PROXY_HOPS = 10
const MAX_DISBURSEMENT_DELAY_SECONDS = 3_600
const MAX_DISBURSEMENT_RETRY_SECONDS = 600
const MAX_TREASURY_TIMEOUT_SECONDS = 10
const MAX_TREASURY_TRANSIENT_FAILURES = 10
const MAX_STUCK_NEGOTIATION_MINUTES = 1_440
const TREASURY_MODES = [
    'OK',
    'TRANSIENT_ERROR',
    'TIMEOUT_AFTER_SUCCESS',
    'PERMANENT_REJECTION',
] as const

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

    @MinLength(MIN_JWT_SECRET_LENGTH, {
        message: `$property must be a text of at least ${MIN_JWT_SECRET_LENGTH} characters`,
    })
    JWT_SECRET!: string

    @IsIntegerBetween(1, MAX_PORT)
    PORT: number = 3000

    @IsIntegerBetween(1, MAX_CONNECTION_LIMIT)
    DATABASE_CONNECTION_LIMIT: number = 10

    @IsIntegerBetween(1, MAX_POOL_TIMEOUT_SECONDS)
    DATABASE_POOL_TIMEOUT_SECONDS: number = 2

    @IsIntegerBetween(1, MAX_CONNECT_TIMEOUT_SECONDS)
    DATABASE_CONNECT_TIMEOUT_SECONDS: number = 3

    @IsIntegerBetween(1, MAX_REQUESTS_PER_MINUTE)
    RATE_LIMIT_WRITES_PER_MINUTE: number = 300

    @IsIntegerBetween(1, MAX_REQUESTS_PER_MINUTE)
    RATE_LIMIT_READS_PER_MINUTE: number = 600

    @IsIntegerBetween(1, MAX_REQUESTS_PER_MINUTE)
    RATE_LIMIT_LOGIN_PER_MINUTE: number = 10

    @IsIntegerBetween(0, MAX_PROXY_HOPS)
    TRUST_PROXY_HOPS: number = 0

    @IsIntegerBetween(0, MAX_DISBURSEMENT_DELAY_SECONDS)
    DISBURSEMENT_DELAY_SECONDS: number = 15

    @IsIntegerBetween(0, MAX_DISBURSEMENT_RETRY_SECONDS)
    DISBURSEMENT_RETRY_SECONDS: number = 5

    @IsIn(TREASURY_MODES, { message: `$property must be one of: ${TREASURY_MODES.join(', ')}` })
    TREASURY_MODE: (typeof TREASURY_MODES)[number] = 'OK'

    @IsIntegerBetween(0, MAX_TREASURY_TRANSIENT_FAILURES)
    TREASURY_TRANSIENT_FAILURES: number = 2

    @IsIntegerBetween(1, MAX_TREASURY_TIMEOUT_SECONDS)
    TREASURY_TIMEOUT_SECONDS: number = 5

    @IsIntegerBetween(1, MAX_STUCK_NEGOTIATION_MINUTES)
    STUCK_NEGOTIATION_MINUTES: number = 5
}
