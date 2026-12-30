import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import request, { Response } from 'supertest'
import { seedDatabase } from '../prisma/seed-database'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase } from './setup/test-database'
import { signOperatorToken, signSupplierToken } from './setup/test-tokens'

describe('GET /api/credit-lines/:payerId', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication

    const getCreditLine = (payerId: string, token: string): Promise<Response> =>
        Promise.resolve(
            request(app.getHttpServer())
                .get(`/api/credit-lines/${payerId}`)
                .set('Authorization', `Bearer ${token}`),
        )

    beforeAll(async () => {
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
        await prisma.creditLine.update({
            where: { payerId: 'P-001' },
            data: { reservedAmount: '12500.50', usedAmount: '100.25' },
        })
        await prisma.payer.create({
            data: {
                id: 'P-002',
                name: 'Pagador Sin Facturas Demo',
                creditLine: { create: { limitAmount: '1000.00' } },
            },
        })
        app = await createTestApplication()
    })

    afterAll(async () => {
        await app.close()
        await prisma.$disconnect()
    })

    it('getCreditLine_whenRoleMaySeeIt_returnsExactAmounts', async () => {
        const responses = await Promise.all([
            getCreditLine('P-001', signSupplierToken()),
            getCreditLine('P-001', signOperatorToken()),
        ])

        const creditLine = {
            payerId: 'P-001',
            limitAmount: '50000.00',
            reservedAmount: '12500.50',
            usedAmount: '100.25',
            availableAmount: '37399.25',
        }
        expect(responses.map(response => response.status)).toEqual([200, 200])
        expect(responses.map(response => response.body as object)).toEqual([creditLine, creditLine])
    })

    it('getCreditLine_whenPayerIsMissingOrUnrelated_answersTheSame', async () => {
        const [missing, unrelated, seenByOperator] = await Promise.all([
            getCreditLine('P-999', signSupplierToken()),
            getCreditLine('P-002', signSupplierToken()),
            getCreditLine('P-002', signOperatorToken()),
        ])

        const requestFields = { correlationId: '', timestamp: '', path: '' }
        expect([missing.status, unrelated.status, seenByOperator.status]).toEqual([404, 404, 200])
        expect(missing.body).toMatchObject({ code: 'CREDIT_LINE_NOT_FOUND', details: [] })
        expect({ ...(unrelated.body as object), ...requestFields }).toEqual({
            ...(missing.body as object),
            ...requestFields,
        })
    })
})
