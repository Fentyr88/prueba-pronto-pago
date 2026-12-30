import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { seedDatabase } from '../prisma/seed-database'
import { cleanTestDatabase } from './setup/test-database'

const ANNEX_A_INVOICES = [
    'INV-001 S-001 P-001 10000.00 2026-04-16 AVAILABLE',
    'INV-002 S-001 P-001 2500.50 2026-04-01 AVAILABLE',
    'INV-003 S-001 P-001 1006.00 2026-04-01 AVAILABLE',
    'INV-004 S-001 P-001 200.00 2026-03-12 AVAILABLE',
    'INV-005 S-001 P-001 8000.00 2026-03-06 AVAILABLE',
    'INV-006 S-001 P-001 5000.00 2026-09-30 AVAILABLE',
    'INV-007 S-001 P-001 3000.00 2026-05-15 NEGOTIATED',
    'INV-008 S-001 P-001 4200.00 2026-05-29 AVAILABLE',
    'INV-009 S-001 P-001 12000.00 2026-06-10 AVAILABLE',
    'INV-010 S-002 P-001 7500.00 2026-04-20 AVAILABLE',
    'INV-011 S-002 P-001 30000.00 2026-04-15 AVAILABLE',
    'INV-012 S-001 P-001 30000.00 2026-04-15 AVAILABLE',
    'INV-013 S-001 P-001 1500.00 2026-04-10 BLOCKED',
]

const toCalendarDate = (date: Date): string => date.toISOString().slice(0, 10)

describe('seedDatabase', () => {
    const prisma = new PrismaClient()

    const readInvoices = async (): Promise<string[]> => {
        const invoices = await prisma.invoice.findMany({ orderBy: { id: 'asc' } })
        return invoices.map(invoice =>
            [
                invoice.id,
                invoice.supplierId,
                invoice.payerId,
                invoice.amount.toFixed(2),
                toCalendarDate(invoice.dueDate),
                invoice.status,
            ].join(' '),
        )
    }

    beforeEach(async () => {
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
    })

    afterAll(() => prisma.$disconnect())

    it('seedDatabase_whenEmpty_loadsAnnexAInvoices', async () => {
        const invoices = await readInvoices()

        expect(invoices).toEqual(ANNEX_A_INVOICES)
    })

    it('seedDatabase_whenEmpty_loadsAnnexACompaniesAndCreditLine', async () => {
        const suppliers = await prisma.supplier.findMany({ orderBy: { id: 'asc' } })
        const payers = await prisma.payer.findMany()
        const creditLine = await prisma.creditLine.findUniqueOrThrow({
            where: { payerId: 'P-001' },
        })

        expect(suppliers).toEqual([
            { id: 'S-001', name: 'Proveedor Andino Demo S.A.' },
            { id: 'S-002', name: 'Distribuciones Litoral Demo Cía. Ltda.' },
        ])
        expect(payers).toEqual([{ id: 'P-001', name: 'Corporación Ancla Demo S.A.' }])
        expect(creditLine.limitAmount.toFixed(2)).toBe('50000.00')
        expect(creditLine.reservedAmount.toFixed(2)).toBe('0.00')
        expect(creditLine.usedAmount.toFixed(2)).toBe('0.00')
    })

    it('seedDatabase_whenEmpty_loadsAnnexARatesAndHolidays', async () => {
        const rateTiers = await prisma.rateTier.findMany({ orderBy: { minTermDays: 'asc' } })
        const holidays = await prisma.holiday.findMany({ orderBy: { date: 'asc' } })

        expect(
            rateTiers.map(
                tier => `${tier.minTermDays}-${tier.maxTermDays} ${tier.annualRate.toFixed(4)}`,
            ),
        ).toEqual(['10-30 0.0900', '31-60 0.1050', '61-90 0.1200', '91-120 0.1350'])
        expect(holidays.map(holiday => toCalendarDate(holiday.date))).toEqual([
            '2026-03-09',
            '2026-05-01',
        ])
    })

    it('seedDatabase_whenEmpty_loadsUsersWithoutPlainPassword', async () => {
        const users = await prisma.userAccount.findMany({ orderBy: { email: 'asc' } })

        expect(users.map(user => [user.email, user.role, user.supplierId])).toEqual([
            ['operador@demo.test', 'OPERATOR', null],
            ['proveedor1@demo.test', 'SUPPLIER', 'S-001'],
            ['proveedor2@demo.test', 'SUPPLIER', 'S-002'],
        ])
        expect(users.every(user => user.passwordHash.startsWith('scrypt$'))).toBe(true)
    })

    it('seedDatabase_whenRunAgain_neitherDuplicatesNorOverwrites', async () => {
        await prisma.invoice.update({ where: { id: 'INV-001' }, data: { status: 'BLOCKED' } })
        const usersBefore = await prisma.userAccount.findMany({ orderBy: { email: 'asc' } })

        await seedDatabase(prisma, randomUUID())

        const usersAfter = await prisma.userAccount.findMany({ orderBy: { email: 'asc' } })
        expect(usersAfter).toEqual(usersBefore)
        expect(await readInvoices()).toEqual([
            'INV-001 S-001 P-001 10000.00 2026-04-16 BLOCKED',
            ...ANNEX_A_INVOICES.slice(1),
        ])
    })
})
