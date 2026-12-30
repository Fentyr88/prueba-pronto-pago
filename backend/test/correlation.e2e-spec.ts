import { NestExpressApplication } from '@nestjs/platform-express'
import request from 'supertest'
import { ErrorProbeController } from './setup/error-probe.controller'
import { createTestApplication } from './setup/test-application'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

type LogLine = Record<string, unknown>

describe('correlation', () => {
    let app: NestExpressApplication
    let writtenLines: string[]

    const readLogLines = (): LogLine[] =>
        writtenLines
            .join('')
            .split('\n')
            .filter(line => line.startsWith('{'))
            .map(line => JSON.parse(line) as LogLine)

    beforeAll(async () => {
        app = await createTestApplication({ controllers: [ErrorProbeController] })
    })

    beforeEach(() => {
        writtenLines = []
        const captureLine = (chunk: string | Uint8Array): boolean => {
            writtenLines.push(chunk.toString())
            return true
        }
        jest.spyOn(process.stdout, 'write').mockImplementation(captureLine)
        jest.spyOn(process.stderr, 'write').mockImplementation(captureLine)
    })

    afterEach(() => jest.restoreAllMocks())

    afterAll(() => app.close())

    it('request_whenCorrelationIsValid_keepsItInHeaderBodyAndLogs', async () => {
        const correlationId = 'client-request-0001'

        const response = await request(app.getHttpServer())
            .get('/api/probe/unexpected?token=hidden-value')
            .set('x-correlation-id', correlationId)

        const lines = readLogLines()
        expect(response.headers['x-correlation-id']).toBe(correlationId)
        expect((response.body as LogLine).correlationId).toBe(correlationId)
        expect(lines.length).toBeGreaterThanOrEqual(2)
        expect(lines.every(line => line.correlationId === correlationId)).toBe(true)
        expect(writtenLines.join('')).not.toContain('hidden-value')
    })

    it('request_whenFinished_logsMethodPathStatusAndDuration', async () => {
        await request(app.getHttpServer()).get('/api/health')

        const lines = readLogLines()
        expect(lines).toHaveLength(1)
        expect(lines[0]?.message).toMatchObject({
            event: 'http_request',
            method: 'GET',
            path: '/api/health',
            statusCode: 200,
            durationMilliseconds: expect.any(Number) as number,
        })
    })

    it.each(['short', 'has spaces inside', `a${'b'.repeat(64)}`, '{"json":true}', '-starts-dash'])(
        'request_whenCorrelationIs_%s_replacesItWithUuid',
        async invalidCorrelationId => {
            const response = await request(app.getHttpServer())
                .get('/api/health')
                .set('x-correlation-id', invalidCorrelationId)

            expect(response.headers['x-correlation-id']).toMatch(UUID)
        },
    )
})
