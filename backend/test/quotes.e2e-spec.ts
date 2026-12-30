import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import request, { Response } from 'supertest'
import { seedDatabase } from '../prisma/seed-database'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase } from './setup/test-database'
import { signSupplierToken } from './setup/test-tokens'

const FIFTEEN_MINUTES = 15 * 60 * 1000

interface QuoteBody {
    id: string
    quotedAt: string
    expiresAt: string
}

interface QuoteOptions {
    key?: string
    correlationId?: string
}

describe('POST /api/negotiations', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication
    let supplierUserId: string

    const quote = (
        body: object,
        { key = randomUUID(), correlationId = randomUUID() }: QuoteOptions = {},
    ): Promise<Response> =>
        Promise.resolve(
            request(app.getHttpServer())
                .post('/api/negotiations')
                .set('Authorization', `Bearer ${signSupplierToken({ subject: supplierUserId })}`)
                .set('Idempotency-Key', key)
                .set('x-correlation-id', correlationId)
                .send(body),
        )

    beforeAll(async () => {
        app = await createTestApplication()
    })

    beforeEach(async () => {
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
        const user = await prisma.userAccount.findUniqueOrThrow({
            where: { email: 'proveedor1@demo.test' },
        })
        supplierUserId = user.id
    })

    afterAll(async () => {
        await app.close()
        await prisma.$disconnect()
    })

    it('createQuote_whenInvoicesAreEligible_returnsTheExactBreakdown', async () => {
        const response = await quote({ invoiceIds: ['INV-001', 'INV-002'] })

        const { id, quotedAt, expiresAt, ...breakdown } = response.body as QuoteBody
        expect(response.status).toBe(201)
        expect(id).toHaveLength(36)
        expect(Date.parse(expiresAt) - Date.parse(quotedAt)).toBe(FIFTEEN_MINUTES)
        expect(breakdown).toEqual({
            status: 'QUOTED',
            supplierId: 'S-001',
            payerId: 'P-001',
            valueDate: '2026-03-02',
            remainingSeconds: 900,
            totalAmount: '12500.50',
            totalDiscount: '150.00',
            totalFee: '62.50',
            totalNet: '12288.00',
            invoices: [
                {
                    invoiceId: 'INV-001',
                    amount: '10000.00',
                    termDays: 45,
                    annualRate: '0.1050',
                    discount: '131.25',
                    fee: '50.00',
                    net: '9818.75',
                },
                {
                    invoiceId: 'INV-002',
                    amount: '2500.50',
                    termDays: 30,
                    annualRate: '0.0900',
                    discount: '18.75',
                    fee: '12.50',
                    net: '2469.25',
                },
            ],
        })
    })

    it('createQuote_whenItSucceeds_storesTheQuoteWithoutReservingAnything', async () => {
        const correlationId = randomUUID()

        const response = await quote({ invoiceIds: ['INV-001', 'INV-002'] }, { correlationId })

        const { id, quotedAt, expiresAt } = response.body as QuoteBody
        const negotiation = await prisma.negotiation.findUniqueOrThrow({
            where: { id },
            include: { invoices: { orderBy: { invoiceId: 'asc' } }, events: true },
        })
        const creditLine = await prisma.creditLine.findUniqueOrThrow({
            where: { payerId: 'P-001' },
        })
        expect(negotiation).toMatchObject({
            supplierId: 'S-001',
            status: 'QUOTED',
            valueDate: new Date('2026-03-02'),
            quotedAt: new Date(quotedAt),
            expiresAt: new Date(expiresAt),
        })
        expect(negotiation.totalNet.toFixed(2)).toBe('12288.00')
        expect(
            negotiation.invoices.map(invoice => [
                invoice.invoiceId,
                invoice.termDays,
                invoice.annualRate.toFixed(4),
                invoice.net.toFixed(2),
                invoice.reservedAt,
            ]),
        ).toEqual([
            ['INV-001', 45, '0.1050', '9818.75', null],
            ['INV-002', 30, '0.0900', '2469.25', null],
        ])
        expect(negotiation.events).toHaveLength(1)
        expect(negotiation.events[0]).toMatchObject({
            type: 'QUOTED',
            fromStatus: null,
            toStatus: 'QUOTED',
            actor: supplierUserId,
            correlationId,
            occurredAt: new Date(quotedAt),
        })
        expect(creditLine.reservedAmount.toFixed(2)).toBe('0.00')
        expect(await prisma.creditMovement.count()).toBe(0)
    })

    it('createQuote_whenInvoicesAreNotEligible_explainsEachOneAndStoresNothing', async () => {
        const response = await quote({
            invoiceIds: ['INV-001', 'INV-005', 'INV-010', 'INV-013', 'INV-999'],
        })

        const { code, details } = response.body as {
            code: string
            details: { invoiceId: string; reason: string; message: string }[]
        }
        const [, foreign, , missing] = details
        expect(response.status).toBe(422)
        expect(code).toBe('INVOICES_NOT_ELIGIBLE')
        expect(details.map(({ invoiceId, reason }) => [invoiceId, reason])).toEqual([
            ['INV-005', 'TERM_TOO_SHORT'],
            ['INV-010', 'INVOICE_NOT_FOUND'],
            ['INV-013', 'INVOICE_BLOCKED'],
            ['INV-999', 'INVOICE_NOT_FOUND'],
        ])
        expect(foreign?.message).toBe(missing?.message)
        expect(await prisma.negotiation.count()).toBe(0)
    })

    it('createQuote_whenKeyIsReusedWithOtherInvoices_isRejectedWithoutEffects', async () => {
        const key = randomUUID()
        await quote({ invoiceIds: ['INV-001'] }, { key })

        const response = await quote({ invoiceIds: ['INV-002'] }, { key })

        expect(response.status).toBe(422)
        expect(response.body).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
        expect(await prisma.negotiation.count()).toBe(1)
    })

    it('createQuote_whenInvoicesHaveDifferentPayers_isRejected', async () => {
        await prisma.payer.create({ data: { id: 'P-002', name: 'Otro Pagador Demo' } })
        await prisma.invoice.update({ where: { id: 'INV-002' }, data: { payerId: 'P-002' } })

        const response = await quote({ invoiceIds: ['INV-001', 'INV-002'] })

        expect(response.status).toBe(422)
        expect(response.body).toMatchObject({
            code: 'INVOICES_NOT_ELIGIBLE',
            details: [
                { invoiceId: 'INV-001', reason: 'MIXED_PAYERS' },
                { invoiceId: 'INV-002', reason: 'MIXED_PAYERS' },
            ],
        })
        expect(await prisma.negotiation.count()).toBe(0)
    })

    it.each([
        ['isEmpty', { invoiceIds: [] }],
        [
            'hasFiftyOneInvoices',
            { invoiceIds: Array.from({ length: 51 }, (_item, index) => `INV-${index + 100}`) },
        ],
        ['repeatsAnInvoice', { invoiceIds: ['INV-001', 'INV-001'] }],
        ['includesAmounts', { invoiceIds: ['INV-001'], totalAmount: '1.00' }],
        ['includesObjectsWithoutText', { invoiceIds: [{ toString: 1 }, { toString: 2 }] }],
    ])('createQuote_whenRequest_%s_isInvalid', async (_scenario, body) => {
        const response = await quote(body)

        expect(response.status).toBe(400)
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' })
        expect(await prisma.negotiation.count()).toBe(0)
        expect(await prisma.idempotencyRecord.count()).toBe(0)
    })

    it('createQuote_whenTheUserNoLongerExists_isUnauthenticated', async () => {
        await prisma.userAccount.delete({ where: { id: supplierUserId } })

        const response = await quote({ invoiceIds: ['INV-001'] })

        expect(response.status).toBe(401)
        expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' })
        expect(await prisma.negotiation.count()).toBe(0)
        expect(await prisma.idempotencyRecord.count()).toBe(0)
    })

    it('createQuote_whenRequestsExceedTheConnections_answersAll', async () => {
        const responses = await Promise.all(
            Array.from({ length: 20 }, () => quote({ invoiceIds: ['INV-001'] })),
        )

        expect(new Set(responses.map(response => response.status))).toEqual(new Set([201]))
        expect(await prisma.negotiation.count()).toBe(20)
    })
})
