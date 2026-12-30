import { validateEnvironment } from './env.validation'

const VALID_ENVIRONMENT = {
    DATABASE_URL: 'postgresql://user:hidden-password@localhost:5432/early_payment?schema=public',
    BUSINESS_CLOCK_START: '2026-03-02T10:00:00-05:00',
    CORS_ORIGIN: 'http://localhost:4200',
    JWT_SECRET: 's'.repeat(32),
}

const captureMessage = (environment: NodeJS.ProcessEnv): string => {
    try {
        validateEnvironment(environment)
    } catch (error) {
        return error instanceof Error ? error.message : ''
    }
    return ''
}

describe('validateEnvironment', () => {
    it('validateEnvironment_whenOnlyRequiredValuesAreSet_appliesTechnicalDefaults', () => {
        const environment = { ...VALID_ENVIRONMENT, PORT: '', DATABASE_CONNECTION_LIMIT: '' }

        const configuration = validateEnvironment(environment)

        expect(configuration).toMatchObject({
            ...VALID_ENVIRONMENT,
            PORT: 3000,
            DATABASE_CONNECTION_LIMIT: 10,
            DATABASE_POOL_TIMEOUT_SECONDS: 2,
            DATABASE_CONNECT_TIMEOUT_SECONDS: 3,
            RATE_LIMIT_WRITES_PER_MINUTE: 300,
            RATE_LIMIT_READS_PER_MINUTE: 600,
            RATE_LIMIT_LOGIN_PER_MINUTE: 10,
            TRUST_PROXY_HOPS: 0,
            DISBURSEMENT_DELAY_SECONDS: 15,
            DISBURSEMENT_RETRY_SECONDS: 5,
            TREASURY_MODE: 'OK',
            TREASURY_TRANSIENT_FAILURES: 2,
            TREASURY_TIMEOUT_SECONDS: 5,
            STUCK_NEGOTIATION_MINUTES: 5,
        })
    })

    it.each(['DATABASE_URL', 'BUSINESS_CLOCK_START', 'CORS_ORIGIN', 'JWT_SECRET'])(
        'validateEnvironment_when_%s_isMissingOrEmpty_namesIt',
        name => {
            const missing = captureMessage({ ...VALID_ENVIRONMENT, [name]: undefined })
            const empty = captureMessage({ ...VALID_ENVIRONMENT, [name]: '' })

            expect(missing).toContain(`${name} is required`)
            expect(empty).toContain(`${name} is required`)
        },
    )

    it.each([
        ['DATABASE_URL', 'mysql://user:hidden-password@localhost/early_payment'],
        ['DATABASE_URL', 'hidden-password'],
        ['BUSINESS_CLOCK_START', '2026-03-02T10:00:00'],
        ['BUSINESS_CLOCK_START', '2026-03-02'],
        ['BUSINESS_CLOCK_START', '2026-02-30T10:00:00-05:00'],
        ['BUSINESS_CLOCK_START', '2026-03-02T25:00:00Z'],
        ['BUSINESS_CLOCK_START', 'REAL'],
        ['CORS_ORIGIN', '*'],
        ['CORS_ORIGIN', 'http://localhost:4200/path'],
        ['JWT_SECRET', 's'.repeat(31)],
        ['RATE_LIMIT_WRITES_PER_MINUTE', '-7'],
        ['RATE_LIMIT_READS_PER_MINUTE', 'many'],
        ['RATE_LIMIT_LOGIN_PER_MINUTE', '-7'],
        ['TRUST_PROXY_HOPS', '-1'],
        ['DISBURSEMENT_RETRY_SECONDS', '-1'],
        ['TREASURY_MODE', 'ALWAYS_FAILS'],
        ['TREASURY_TRANSIENT_FAILURES', '-1'],
        ['TREASURY_TIMEOUT_SECONDS', '11'],
        ['STUCK_NEGOTIATION_MINUTES', '1441'],
        ['PORT', '70000'],
        ['PORT', '30a0'],
        ['DATABASE_CONNECTION_LIMIT', '-7'],
        ['DATABASE_POOL_TIMEOUT_SECONDS', '-1'],
        ['DATABASE_CONNECT_TIMEOUT_SECONDS', '-1'],
        ['DATABASE_CONNECT_TIMEOUT_SECONDS', '2.5'],
    ])('validateEnvironment_when_%s_isInvalid_namesItWithoutItsValue', (name, value) => {
        const message = captureMessage({ ...VALID_ENVIRONMENT, [name]: value })

        expect(message).toContain(`${name} must be`)
        expect(message).not.toContain(value)
        expect(message).not.toContain('hidden-password')
    })

    it('validateEnvironment_whenSeveralValuesFail_namesAllOfThem', () => {
        const message = captureMessage({ CORS_ORIGIN: '*' })

        expect(message).toContain('DATABASE_URL')
        expect(message).toContain('BUSINESS_CLOCK_START')
        expect(message).toContain('CORS_ORIGIN')
    })

    it.each(['real', '2026-03-02T15:00:00Z', '2024-02-29T10:00:00.500+05:30'])(
        'validateEnvironment_whenClockStartIs_%s_acceptsIt',
        clockStart => {
            const configuration = validateEnvironment({
                ...VALID_ENVIRONMENT,
                BUSINESS_CLOCK_START: clockStart,
            })

            expect(configuration.BUSINESS_CLOCK_START).toBe(clockStart)
        },
    )
})
