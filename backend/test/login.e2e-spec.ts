import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import request, { Response } from 'supertest'
import { seedDatabase } from '../prisma/seed-database'
import { AccessProbeController } from './setup/access-probe.controller'
import { captureOutput } from './setup/captured-output'
import { createTestApplication, TEST_JWT_SECRET } from './setup/test-application'
import { cleanTestDatabase } from './setup/test-database'

const LONGEST_PASSWORD = `clave con tildes áéíóú ñ ${randomUUID()} `.padEnd(127, 'x').concat(' ')

const createEmailOfLength = (length: number): string => {
    const label = 'a'.repeat(63)
    const domain = `${label}.${label}.${label}.test`
    return `${'b'.repeat(length - domain.length - 1)}@${domain}`
}

interface LoginBody {
    accessToken: string
    expiresInSeconds: number
    user: { email: string; role: string; supplierId: string | null }
}

describe('POST /api/auth/login', () => {
    let app: NestExpressApplication

    const login = (body: object): Promise<Response> =>
        Promise.resolve(request(app.getHttpServer()).post('/api/auth/login').send(body))

    beforeAll(async () => {
        const prisma = new PrismaClient()
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, LONGEST_PASSWORD)
        await prisma.$disconnect()
        app = await createTestApplication({ controllers: [AccessProbeController] })
    })

    afterEach(() => jest.restoreAllMocks())

    afterAll(() => app.close())

    it.each([
        ['proveedor1@demo.test', 'SUPPLIER', 'S-001', 'supplier'],
        ['proveedor2@demo.test', 'SUPPLIER', 'S-002', 'supplier'],
        ['operador@demo.test', 'OPERATOR', null, 'operator'],
    ])('login_whenUserIs_%s_returnsUsableToken', async (email, role, supplierId, route) => {
        const response = await login({ email, password: LONGEST_PASSWORD })

        const body = response.body as LoginBody
        const probe = await request(app.getHttpServer())
            .get(`/api/access-probe/${route}`)
            .set('Authorization', `Bearer ${body.accessToken}`)
        expect(response.status).toBe(200)
        expect(response.headers['cache-control']).toBe('no-store')
        expect(body.expiresInSeconds).toBe(1800)
        expect(body.user).toEqual({ email, role, supplierId })
        expect(probe.status).toBe(200)
    })

    it('login_whenEmailHasUppercase_isAccepted', async () => {
        const response = await login({
            email: 'Proveedor1@Demo.TEST',
            password: LONGEST_PASSWORD,
        })

        expect(response.status).toBe(200)
    })

    it('login_whenEmailIsUnknownOrPasswordIsWrong_answersTheSame', async () => {
        const responses = await Promise.all([
            login({ email: 'nadie@demo.test', password: LONGEST_PASSWORD }),
            login({ email: 'proveedor1@demo.test', password: randomUUID() }),
        ])

        const [unknownEmail, wrongPassword] = responses.map(response => ({
            ...(response.body as object),
            correlationId: '',
            timestamp: '',
        }))
        expect(responses.map(response => response.status)).toEqual([401, 401])
        expect(unknownEmail).toMatchObject({ code: 'INVALID_CREDENTIALS', details: [] })
        expect(unknownEmail).toEqual(wrongPassword)
    })

    it('login_whenEmailHasTheMaximumLength_passesTheFormat', async () => {
        const email = createEmailOfLength(254)

        const response = await login({ email, password: randomUUID() })

        expect(email).toHaveLength(254)
        expect(response.status).toBe(401)
    })

    it.each([
        ['email', 'not-an-email-7f3a'],
        ['email', 'double..dot@demo.test'],
        ['email', ' leading-space@demo.test'],
        ['email', 'line-break@demo.test\n'],
        ['email', createEmailOfLength(255)],
        ['email', { $ne: 'object-value-7f3a' }],
        ['password', ''],
        ['password', 'x'.repeat(129)],
        ['password', 'control\u0007character'],
        ['password', 'line\nbreak'],
        ['password', 918273645],
    ])('login_when_%s_isInvalid_explainsTheFieldWithoutItsValue_%#', async (field, value) => {
        const credentials = { email: 'proveedor1@demo.test', password: LONGEST_PASSWORD }

        const response = await login({ ...credentials, [field]: value })

        const { code, details } = response.body as {
            code: string
            details: { field: string; messages: string[] }[]
        }
        expect(response.status).toBe(400)
        expect(code).toBe('VALIDATION_FAILED')
        expect(details.map(detail => detail.field)).toEqual([field])
        expect(details[0]?.messages).toHaveLength(1)
        if (value !== '') {
            const visibleValue = typeof value === 'object' ? 'object-value-7f3a' : String(value)
            expect(response.text).not.toContain(visibleValue.trim())
        }
    })

    it('login_whenItSucceedsOrFails_writesNoSecretsToLogs', async () => {
        const wrongPassword = randomUUID()
        const writtenLines = captureOutput()

        const accepted = await login({ email: 'operador@demo.test', password: LONGEST_PASSWORD })
        const rejected = await login({ email: 'operador@demo.test', password: wrongPassword })
        const { accessToken } = accepted.body as LoginBody
        await request(app.getHttpServer())
            .get('/api/access-probe/supplier')
            .set('Authorization', `Bearer ${accessToken}`)

        const output = writtenLines.join('')
        const correlationId = (rejected.body as { correlationId: string }).correlationId
        expect(output).toContain('"code":"INVALID_CREDENTIALS"')
        expect(output).toContain('"code":"FORBIDDEN"')
        expect(output).toContain(correlationId)
        for (const secret of [
            LONGEST_PASSWORD.trim(),
            wrongPassword,
            accessToken,
            TEST_JWT_SECRET,
            'operador@demo.test',
        ]) {
            expect(output).not.toContain(secret)
        }
        expect(rejected.text).not.toContain(wrongPassword)
    })
})
