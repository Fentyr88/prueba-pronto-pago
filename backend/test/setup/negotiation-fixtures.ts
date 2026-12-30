import { randomUUID } from 'node:crypto'
import { Negotiation, PrismaClient } from '@prisma/client'

const QUOTED_AT = new Date('2026-03-02T15:00:00Z')
const EXPIRES_AT = new Date('2026-03-02T15:15:00Z')

export const createNegotiation = (prisma: PrismaClient): Promise<Negotiation> =>
    prisma.negotiation.create({
        data: {
            supplierId: 'S-001',
            payerId: 'P-001',
            valueDate: new Date('2026-03-02'),
            totalAmount: '10000.00',
            totalDiscount: '131.25',
            totalFee: '50.00',
            totalNet: '9818.75',
            quotedAt: QUOTED_AT,
            expiresAt: EXPIRES_AT,
            paymentReference: randomUUID(),
        },
    })

export const createReservedInvoice = async (
    prisma: PrismaClient,
    negotiationId: string,
): Promise<void> => {
    await prisma.negotiationInvoice.create({
        data: {
            negotiationId,
            invoiceId: 'INV-001',
            amount: '10000.00',
            termDays: 45,
            annualRate: '0.1050',
            discount: '131.25',
            fee: '50.00',
            net: '9818.75',
            reservedAt: QUOTED_AT,
        },
    })
}

export const createAuditRows = async (
    prisma: PrismaClient,
    negotiationId: string,
): Promise<void> => {
    const audit = {
        negotiationId,
        actor: 'SYSTEM',
        correlationId: randomUUID(),
        occurredAt: QUOTED_AT,
    }
    await prisma.creditMovement.create({
        data: {
            ...audit,
            payerId: 'P-001',
            type: 'RESERVE',
            amount: '10000.00',
            reservedAfter: '10000.00',
            usedAfter: '0.00',
        },
    })
    await prisma.negotiationEvent.create({
        data: { ...audit, type: 'CONFIRMED', fromStatus: 'QUOTED', toStatus: 'CONFIRMED' },
    })
}

export const createOpenAttempt = async (
    prisma: PrismaClient,
    negotiationId: string,
    number: number,
): Promise<void> => {
    await prisma.disbursementAttempt.create({
        data: { negotiationId, cycle: 1, number, leaseExpiresAt: EXPIRES_AT },
    })
}
