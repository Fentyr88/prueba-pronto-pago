import { randomUUID } from 'node:crypto'
import { NestExpressApplication } from '@nestjs/platform-express'
import { PrismaClient } from '@prisma/client'
import request, { Response } from 'supertest'
import { seedDatabase } from '../prisma/seed-database'
import { createNegotiation, createReservedInvoice } from './setup/negotiation-fixtures'
import { createTestApplication } from './setup/test-application'
import { cleanTestDatabase } from './setup/test-database'
import { signOperatorToken, signSupplierToken, signTokenWithClaims } from './setup/test-tokens'

interface InvoicePageBody {
    items: { id: string; isEligible: boolean; ineligibilityReason: string | null }[]
    page: number
    pageSize: number
    total: number
}

const listInvoices = (
    app: NestExpressApplication,
    { token = signSupplierToken(), query = '' } = {},
): Promise<Response> =>
    Promise.resolve(
        request(app.getHttpServer())
            .get(`/api/invoices${query}`)
            .set('Authorization', `Bearer ${token}`),
    )

describe('GET /api/invoices', () => {
    const prisma = new PrismaClient()
    let app: NestExpressApplication

    beforeAll(async () => {
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
        await createReservedInvoice(prisma, (await createNegotiation(prisma)).id)
        app = await createTestApplication()
    })

    afterAll(async () => {
        await app.close()
        await prisma.$disconnect()
    })

    it('listInvoices_whenSupplierHasEveryCase_explainsEachInvoice', async () => {
        const response = await listInvoices(app)

        const { items } = response.body as InvoicePageBody
        expect(response.status).toBe(200)
        expect(items[1]).toEqual({
            id: 'INV-002',
            payerId: 'P-001',
            amount: '2500.50',
            dueDate: '2026-04-01',
            status: 'AVAILABLE',
            isEligible: true,
            ineligibilityReason: null,
        })
        expect(
            items.map(invoice => [invoice.id, invoice.isEligible, invoice.ineligibilityReason]),
        ).toEqual([
            ['INV-001', false, 'INVOICE_IN_ACTIVE_NEGOTIATION'],
            ['INV-002', true, null],
            ['INV-003', true, null],
            ['INV-004', true, null],
            ['INV-005', false, 'TERM_TOO_SHORT'],
            ['INV-006', false, 'TERM_TOO_LONG'],
            ['INV-007', false, 'INVOICE_ALREADY_NEGOTIATED'],
            ['INV-008', true, null],
            ['INV-009', true, null],
            ['INV-012', true, null],
            ['INV-013', false, 'INVOICE_BLOCKED'],
        ])
    })

    it('listInvoices_whenSupplierIsAnother_returnsOnlyItsInvoices', async () => {
        const token = signTokenWithClaims({ role: 'SUPPLIER', supplierId: 'S-002' })

        const response = await listInvoices(app, { token })

        const { items, total } = response.body as InvoicePageBody
        expect(items.map(invoice => invoice.id)).toEqual(['INV-010', 'INV-011'])
        expect(total).toBe(2)
    })

    it('listInvoices_whenAnswered_forbidsStoringTheResponse', async () => {
        const response = await listInvoices(app)

        expect(response.status).toBe(200)
        expect(response.headers['cache-control']).toBe('no-store')
    })

    it('listInvoices_whenPageIsRequested_returnsThatPage', async () => {
        const response = await listInvoices(app, { query: '?page=2&pageSize=5' })

        const { items, ...page } = response.body as InvoicePageBody
        expect(items.map(invoice => invoice.id)).toEqual([
            'INV-006',
            'INV-007',
            'INV-008',
            'INV-009',
            'INV-012',
        ])
        expect(page).toEqual({ page: 2, pageSize: 5, total: 11 })
    })

    it('listInvoices_whenPageIsOutOfRange_isRejected', async () => {
        const response = await listInvoices(app, { query: '?page=0&pageSize=51' })

        const { code, details } = response.body as { code: string; details: { field: string }[] }
        expect(response.status).toBe(400)
        expect(code).toBe('VALIDATION_FAILED')
        expect(details.map(detail => detail.field)).toEqual(['page', 'pageSize'])
    })

    it('listInvoices_whenUserIsOperator_isForbidden', async () => {
        const response = await listInvoices(app, { token: signOperatorToken() })

        expect(response.status).toBe(403)
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' })
    })

    it('listInvoices_onSaturdayBeforeHoliday_countsTheTermFromTuesday', async () => {
        const supplierId = 'S-003'
        await prisma.supplier.create({ data: { id: supplierId, name: 'Proveedor Prueba Demo' } })
        await prisma.invoice.create({
            data: {
                id: 'INV-901',
                supplierId,
                payerId: 'P-001',
                amount: '500.00',
                dueDate: new Date('2026-03-19'),
            },
        })
        const saturdayApp = await createTestApplication({
            environment: { BUSINESS_CLOCK_START: '2026-03-07T10:00:00-05:00' },
        })

        const response = await listInvoices(saturdayApp, {
            token: signTokenWithClaims({ role: 'SUPPLIER', supplierId }),
        })
        await saturdayApp.close()

        const { items } = response.body as InvoicePageBody
        expect(items.map(invoice => invoice.ineligibilityReason)).toEqual(['TERM_TOO_SHORT'])
    })
})
