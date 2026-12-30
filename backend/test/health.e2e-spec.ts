import { NestExpressApplication } from '@nestjs/platform-express'
import request from 'supertest'
import { createTestApplication } from './setup/test-application'

const CLOSED_PORT_URL = 'postgresql://user:hidden-password@127.0.0.1:1/early_payment'

describe('GET /api/health', () => {
    let app: NestExpressApplication

    afterEach(() => app.close())

    it('getHealth_whenDatabaseAnswers_returnsOk', async () => {
        app = await createTestApplication()

        const response = await request(app.getHttpServer()).get('/api/health')

        expect(response.status).toBe(200)
        expect(response.body).toEqual({ status: 'ok' })
    })

    it('getHealth_whenDatabaseIsUnreachable_returnsServiceUnavailable', async () => {
        app = await createTestApplication({ environment: { DATABASE_URL: CLOSED_PORT_URL } })

        const response = await request(app.getHttpServer()).get('/api/health')

        expect(response.status).toBe(503)
        expect(response.headers['retry-after']).toMatch(/^[1-9]\d*$/)
        expect(response.body).toMatchObject({
            statusCode: 503,
            code: 'SERVICE_UNAVAILABLE',
            details: [],
            path: '/api/health',
        })
        expect(response.text).not.toMatch(/prisma|127\.0\.0\.1|hidden-password/i)
    })

    it('getHealth_whenOriginIsConfigured_allowsOnlyThatOrigin', async () => {
        app = await createTestApplication()

        const response = await request(app.getHttpServer())
            .get('/api/health')
            .set('Origin', 'http://other.test')

        expect(response.headers['access-control-allow-origin']).toBe('http://frontend.test')
    })
})
