import { NestExpressApplication } from '@nestjs/platform-express'
import request, { Response } from 'supertest'
import { AccessProbeController } from './setup/access-probe.controller'
import { createTestApplication } from './setup/test-application'
import { signSupplierToken } from './setup/test-tokens'

describe('rate limit', () => {
    let app: NestExpressApplication

    const startApplication = async (environment: NodeJS.ProcessEnv): Promise<void> => {
        app = await createTestApplication({ environment, controllers: [AccessProbeController] })
    }

    const attemptLogin = (forwardedFor = '203.0.113.1'): Promise<Response> =>
        Promise.resolve(
            request(app.getHttpServer())
                .post('/api/auth/login')
                .set('X-Forwarded-For', forwardedFor)
                .send({}),
        )

    const read = (token: string, route = 'supplier'): Promise<Response> =>
        Promise.resolve(
            request(app.getHttpServer())
                .get(`/api/access-probe/${route}`)
                .set('Authorization', `Bearer ${token}`),
        )

    const write = (token: string): Promise<Response> =>
        Promise.resolve(
            request(app.getHttpServer())
                .post('/api/access-probe/supplier')
                .set('Authorization', `Bearer ${token}`),
        )

    const expectTooManyRequests = (response: Response): void => {
        const retryAfterSeconds = parseInt(response.headers['retry-after'] ?? '', 10)
        expect(response.status).toBe(429)
        expect(response.body).toMatchObject({ code: 'TOO_MANY_REQUESTS', details: [] })
        expect(retryAfterSeconds).toBeGreaterThanOrEqual(1)
        expect(retryAfterSeconds).toBeLessThanOrEqual(60)
    }

    afterEach(() => app.close())

    it('login_whenAttemptsExceedTheLimit_isRejectedEvenWithInvalidFormat', async () => {
        await startApplication({ RATE_LIMIT_LOGIN_PER_MINUTE: '2' })

        const responses = [await attemptLogin(), await attemptLogin(), await attemptLogin()]

        expect(responses.map(response => response.status)).toEqual([400, 400, 429])
        expectTooManyRequests(responses[2] as Response)
    })

    it('login_whenNoProxyIsTrusted_ignoresForwardedAddress', async () => {
        await startApplication({ RATE_LIMIT_LOGIN_PER_MINUTE: '1', TRUST_PROXY_HOPS: '0' })
        await attemptLogin('203.0.113.1')

        const response = await attemptLogin('203.0.113.2')

        expectTooManyRequests(response)
    })

    it('login_whenOneProxyIsTrusted_countsEachClientApart', async () => {
        await startApplication({ RATE_LIMIT_LOGIN_PER_MINUTE: '1', TRUST_PROXY_HOPS: '1' })
        await attemptLogin('203.0.113.1')

        const otherClient = await attemptLogin('203.0.113.2')
        const forgedAddress = await attemptLogin('198.51.100.7, 203.0.113.1')

        expect(otherClient.status).toBe(400)
        expectTooManyRequests(forgedAddress)
    })

    it('read_whenLimitIsExceededAcrossRoutes_affectsOnlyThatUserAndKind', async () => {
        await startApplication({ RATE_LIMIT_READS_PER_MINUTE: '2' })
        const [firstUser, secondUser] = [signSupplierToken(), signSupplierToken()]
        await read(firstUser, 'supplier')
        await read(firstUser, 'both')

        const rejected = await read(firstUser, 'supplier')
        const otherUser = await read(secondUser)
        const sameUserWriting = await write(firstUser)

        expectTooManyRequests(rejected)
        expect(otherUser.status).toBe(200)
        expect(sameUserWriting.status).toBe(201)
    })

    it('write_whenLimitIsExceeded_affectsOnlyThatUserAndKind', async () => {
        await startApplication({ RATE_LIMIT_WRITES_PER_MINUTE: '1' })
        const [firstUser, secondUser] = [signSupplierToken(), signSupplierToken()]
        await write(firstUser)

        const rejected = await write(firstUser)
        const otherUser = await write(secondUser)
        const sameUserReading = await read(firstUser)

        expectTooManyRequests(rejected)
        expect(otherUser.status).toBe(201)
        expect(sameUserReading.status).toBe(200)
    })

    it('health_whenCalledManyTimes_isNeverLimited', async () => {
        await startApplication({
            RATE_LIMIT_LOGIN_PER_MINUTE: '1',
            RATE_LIMIT_READS_PER_MINUTE: '1',
        })

        const responses = await Promise.all(
            Array.from({ length: 5 }, () => request(app.getHttpServer()).get('/api/health')),
        )

        expect(responses.map(response => response.status)).toEqual([200, 200, 200, 200, 200])
    })
})
