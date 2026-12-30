import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { seedDatabase } from '../prisma/seed-database'
import {
    createAuditRows,
    createNegotiation,
    createOpenAttempt,
    createReservedInvoice,
} from './setup/negotiation-fixtures'
import { cleanTestDatabase } from './setup/test-database'

const CREDIT_LINE = { where: { payerId: 'P-001' } }
const AUDIT_REJECTION = 'Audit rows cannot be changed or removed'

describe('database invariants', () => {
    const prisma = new PrismaClient()

    beforeEach(async () => {
        await cleanTestDatabase(prisma)
        await seedDatabase(prisma, randomUUID())
    })

    afterAll(() => prisma.$disconnect())

    describe('credit line', () => {
        it.each([
            ['reservedIsNegative', { reservedAmount: '-0.01' }, 'credit_line_reserved_check'],
            ['usedIsNegative', { usedAmount: '-0.01' }, 'credit_line_used_check'],
            [
                'availableIsNegative',
                { reservedAmount: '30000.00', usedAmount: '20000.01' },
                'credit_line_available_check',
            ],
        ])('updateCreditLine_when_%s_isRejected', async (_scenario, data, constraint) => {
            await expect(prisma.creditLine.update({ ...CREDIT_LINE, data })).rejects.toThrow(
                constraint,
            )

            const creditLine = await prisma.creditLine.findUniqueOrThrow(CREDIT_LINE)
            expect(creditLine.reservedAmount.toFixed(2)).toBe('0.00')
            expect(creditLine.usedAmount.toFixed(2)).toBe('0.00')
        })

        it('updateCreditLine_whenLimitIsFullyTaken_isAccepted', async () => {
            const creditLine = await prisma.creditLine.update({
                ...CREDIT_LINE,
                data: { reservedAmount: '30000.00', usedAmount: '20000.00' },
            })

            expect(creditLine.reservedAmount.toFixed(2)).toBe('30000.00')
        })
    })

    describe('invoice reservation', () => {
        it('reserveInvoice_whenAlreadyReserved_isRejected', async () => {
            const [first, second] = [
                await createNegotiation(prisma),
                await createNegotiation(prisma),
            ]
            await createReservedInvoice(prisma, first.id)

            await expect(createReservedInvoice(prisma, second.id)).rejects.toMatchObject({
                code: 'P2002',
            })

            expect(await prisma.negotiationInvoice.count()).toBe(1)
        })

        it('reserveInvoice_whenPreviousReservationWasReleased_isAccepted', async () => {
            const [first, second] = [
                await createNegotiation(prisma),
                await createNegotiation(prisma),
            ]
            await createReservedInvoice(prisma, first.id)
            await prisma.negotiationInvoice.updateMany({
                where: { negotiationId: first.id },
                data: { releasedAt: new Date('2026-03-02T15:05:00Z') },
            })

            await createReservedInvoice(prisma, second.id)

            expect(await prisma.negotiationInvoice.count({ where: { releasedAt: null } })).toBe(1)
        })
    })

    describe('audit', () => {
        const countAuditRows = async (): Promise<number[]> => [
            await prisma.creditMovement.count({ where: { actor: 'SYSTEM' } }),
            await prisma.negotiationEvent.count({ where: { actor: 'SYSTEM' } }),
        ]

        beforeEach(async () => {
            const negotiation = await createNegotiation(prisma)
            await createAuditRows(prisma, negotiation.id)
        })

        it.each([
            [
                'updateCreditMovement',
                () => prisma.$executeRaw`UPDATE credit_movement SET actor = 'OTHER'`,
            ],
            ['deleteCreditMovement', () => prisma.$executeRaw`DELETE FROM credit_movement`],
            ['truncateCreditMovement', () => prisma.$executeRaw`TRUNCATE credit_movement`],
            [
                'updateNegotiationEvent',
                () => prisma.$executeRaw`UPDATE negotiation_event SET actor = 'OTHER'`,
            ],
            ['deleteNegotiationEvent', () => prisma.$executeRaw`DELETE FROM negotiation_event`],
            ['truncateNegotiationEvent', () => prisma.$executeRaw`TRUNCATE negotiation_event`],
            ['truncateParentWithCascade', () => prisma.$executeRaw`TRUNCATE negotiation CASCADE`],
        ])('%s_always_isRejected', async (_operation, changeAudit) => {
            await expect(changeAudit()).rejects.toThrow(AUDIT_REJECTION)

            expect(await countAuditRows()).toEqual([1, 1])
        })
    })

    describe('test cleanup', () => {
        it('cleanTestDatabase_whenFinished_leavesTruncateRejected', async () => {
            await cleanTestDatabase(prisma)

            await expect(prisma.$executeRaw`TRUNCATE credit_movement`).rejects.toThrow(
                AUDIT_REJECTION,
            )
            await expect(prisma.$executeRaw`TRUNCATE negotiation_event`).rejects.toThrow(
                AUDIT_REJECTION,
            )
        })

        it('cleanTestDatabase_whenSchemaIsNotTest_isRefused', async () => {
            const otherSchemaUrl = new URL(process.env.DATABASE_URL ?? '')
            otherSchemaUrl.searchParams.set('schema', 'missing_schema')
            const otherPrisma = new PrismaClient({ datasourceUrl: otherSchemaUrl.toString() })

            await expect(cleanTestDatabase(otherPrisma)).rejects.toThrow(
                'Only the test schema can be cleaned.',
            )

            await otherPrisma.$disconnect()
        })
    })

    describe('payment', () => {
        it('createAttempt_whenAnotherIsOpen_isRejected', async () => {
            const negotiation = await createNegotiation(prisma)
            await createOpenAttempt(prisma, negotiation.id, 1)

            await expect(createOpenAttempt(prisma, negotiation.id, 2)).rejects.toMatchObject({
                code: 'P2002',
            })

            expect(await prisma.disbursementAttempt.count()).toBe(1)
        })

        it('createTreasuryPayment_whenReferenceIsRepeated_isRejected', async () => {
            const payment = {
                reference: randomUUID(),
                amount: '9818.75',
                executedAt: new Date('2026-03-02T15:01:00Z'),
            }
            await prisma.treasuryPayment.create({ data: payment })

            await expect(prisma.treasuryPayment.create({ data: payment })).rejects.toMatchObject({
                code: 'P2002',
            })

            expect(await prisma.treasuryPayment.count()).toBe(1)
        })
    })
})
