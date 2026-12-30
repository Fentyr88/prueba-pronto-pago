import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import request, { Response } from 'supertest'
import { seedDatabase } from '../prisma/seed-database'
import { ErrorProbeController } from './setup/error-probe.controller'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase } from './setup/test-database'

const INTERNAL_DETAILS =
    /prisma|P2002|constraint|unique|select|insert|stack|\.ts|\.js|internal-secret/i
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

describe('error format', () => {
    let app: NestExpressApplication

    const expectStableError = (
        response: Response,
        expected: { statusCode: number; code: string; path: string },
    ): void => {
        const body = response.body as Record<string, unknown>
        expect(response.status).toBe(expected.statusCode)
        expect(Object.keys(body).sort()).toEqual([
            'code',
            'correlationId',
            'details',
            'message',
            'path',
            'statusCode',
            'timestamp',
        ])
        expect(body).toMatchObject(expected)
        expect(body.correlationId).toBe(response.headers['x-correlation-id'])
        expect(body.timestamp).toMatch(ISO_INSTANT)
        expect(response.headers['cache-control']).toBe('no-store')
        expect(response.text).not.toMatch(INTERNAL_DETAILS)
    }

    beforeAll(async () => {
        app = await createTestApplication({ controllers: [ErrorProbeController] })
    })

    afterAll(() => app.close())

    it('request_whenRouteDoesNotExist_returnsRouteNotFound', async () => {
        const response = await request(app.getHttpServer()).get('/api/missing?token=value')

        expectStableError(response, {
            statusCode: 404,
            code: 'ROUTE_NOT_FOUND',
            path: '/api/missing',
        })
    })

    it('request_whenJsonIsMalformed_returnsValidationFailed', async () => {
        const response = await request(app.getHttpServer())
            .post('/api/probe/validation')
            .set('Content-Type', 'application/json')
            .send('{"invoiceId":')

        expectStableError(response, {
            statusCode: 400,
            code: 'VALIDATION_FAILED',
            path: '/api/probe/validation',
        })
    })

    it('request_whenBodyIsTooLarge_returnsPayloadTooLarge', async () => {
        const response = await request(app.getHttpServer())
            .post('/api/probe/validation')
            .send({ invoiceId: 'A'.repeat(200_000) })

        expectStableError(response, {
            statusCode: 413,
            code: 'PAYLOAD_TOO_LARGE',
            path: '/api/probe/validation',
        })
    })

    it('request_whenFieldsAreInvalidOrNotAllowed_explainsEachField', async () => {
        const response = await request(app.getHttpServer())
            .post('/api/probe/validation')
            .send({ invoiceId: 'invalid', amount: '1.00' })

        expectStableError(response, {
            statusCode: 400,
            code: 'VALIDATION_FAILED',
            path: '/api/probe/validation',
        })
        const { details } = response.body as { details: { field: string; messages: string[] }[] }
        expect(details.map(detail => detail.field).sort()).toEqual(['amount', 'invoiceId'])
        expect(details.every(detail => detail.messages.length > 0)).toBe(true)
    })

    it('request_whenDomainErrorIsThrown_returnsItsCodeAndDetails', async () => {
        const response = await request(app.getHttpServer()).get('/api/probe/domain-error')

        expectStableError(response, {
            statusCode: 400,
            code: 'VALIDATION_FAILED',
            path: '/api/probe/domain-error',
        })
        expect((response.body as { details: unknown }).details).toEqual([
            { invoiceId: 'INV-005', reason: 'TERM_TOO_SHORT', message: 'The term is too short.' },
        ])
    })

    it('request_whenUnexpectedErrorHappens_hidesTheCause', async () => {
        const response = await request(app.getHttpServer()).get('/api/probe/unexpected')

        expectStableError(response, {
            statusCode: 500,
            code: 'INTERNAL_ERROR',
            path: '/api/probe/unexpected',
        })
    })

    it('request_whenDatabaseAnswersWithAnError_distinguishesItFromALostConnection', async () => {
        const prisma = new PrismaClient()
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
        await prisma.$disconnect()

        const duplicate = await request(app.getHttpServer()).get('/api/probe/duplicate')
        const brokenRule = await request(app.getHttpServer()).get('/api/probe/broken-rule')

        expectStableError(brokenRule, {
            statusCode: 500,
            code: 'INTERNAL_ERROR',
            path: '/api/probe/broken-rule',
        })
        expectStableError(duplicate, {
            statusCode: 409,
            code: 'CONFLICT',
            path: '/api/probe/duplicate',
        })
    })
})
