import { Prisma } from '@prisma/client'

const PAYER_ID = 'P-001'
const FIRST_SUPPLIER_ID = 'S-001'
const SECOND_SUPPLIER_ID = 'S-002'

const createInvoice = (
    id: string,
    supplierId: string,
    amount: string,
    dueDate: string,
): Prisma.InvoiceCreateManyInput => ({
    id,
    supplierId,
    payerId: PAYER_ID,
    amount,
    dueDate: new Date(dueDate),
})

export const PAYERS: Prisma.PayerCreateManyInput[] = [
    { id: PAYER_ID, name: 'Corporación Ancla Demo S.A.' },
]

export const CREDIT_LINES: Prisma.CreditLineCreateManyInput[] = [
    { payerId: PAYER_ID, limitAmount: '50000.00', reservedAmount: '0.00', usedAmount: '0.00' },
]

export const SUPPLIERS: Prisma.SupplierCreateManyInput[] = [
    { id: FIRST_SUPPLIER_ID, name: 'Proveedor Andino Demo S.A.' },
    { id: SECOND_SUPPLIER_ID, name: 'Distribuciones Litoral Demo Cía. Ltda.' },
]

export const USERS: Omit<Prisma.UserAccountCreateManyInput, 'passwordHash'>[] = [
    { email: 'proveedor1@demo.test', role: 'SUPPLIER', supplierId: FIRST_SUPPLIER_ID },
    { email: 'proveedor2@demo.test', role: 'SUPPLIER', supplierId: SECOND_SUPPLIER_ID },
    { email: 'operador@demo.test', role: 'OPERATOR' },
]

export const RATE_TIERS: Prisma.RateTierCreateManyInput[] = [
    { minTermDays: 10, maxTermDays: 30, annualRate: '0.0900' },
    { minTermDays: 31, maxTermDays: 60, annualRate: '0.1050' },
    { minTermDays: 61, maxTermDays: 90, annualRate: '0.1200' },
    { minTermDays: 91, maxTermDays: 120, annualRate: '0.1350' },
]

export const HOLIDAYS: Prisma.HolidayCreateManyInput[] = [
    { date: new Date('2026-03-09') },
    { date: new Date('2026-05-01') },
]

export const INVOICES: Prisma.InvoiceCreateManyInput[] = [
    createInvoice('INV-001', FIRST_SUPPLIER_ID, '10000.00', '2026-04-16'),
    createInvoice('INV-002', FIRST_SUPPLIER_ID, '2500.50', '2026-04-01'),
    createInvoice('INV-003', FIRST_SUPPLIER_ID, '1006.00', '2026-04-01'),
    createInvoice('INV-004', FIRST_SUPPLIER_ID, '200.00', '2026-03-12'),
    createInvoice('INV-005', FIRST_SUPPLIER_ID, '8000.00', '2026-03-06'),
    createInvoice('INV-006', FIRST_SUPPLIER_ID, '5000.00', '2026-09-30'),
    {
        ...createInvoice('INV-007', FIRST_SUPPLIER_ID, '3000.00', '2026-05-15'),
        status: 'NEGOTIATED',
    },
    createInvoice('INV-008', FIRST_SUPPLIER_ID, '4200.00', '2026-05-29'),
    createInvoice('INV-009', FIRST_SUPPLIER_ID, '12000.00', '2026-06-10'),
    createInvoice('INV-010', SECOND_SUPPLIER_ID, '7500.00', '2026-04-20'),
    createInvoice('INV-011', SECOND_SUPPLIER_ID, '30000.00', '2026-04-15'),
    createInvoice('INV-012', FIRST_SUPPLIER_ID, '30000.00', '2026-04-15'),
    { ...createInvoice('INV-013', FIRST_SUPPLIER_ID, '1500.00', '2026-04-10'), status: 'BLOCKED' },
]
