import { Prisma, PrismaClient } from '@prisma/client'

export const TEST_SCHEMA = 'test'

const requireTestSchema = async (tx: Prisma.TransactionClient): Promise<void> => {
    const [connection] = await tx.$queryRaw<{ schema: string | null }[]>`
        SELECT current_schema()::text AS schema`
    if (connection?.schema !== TEST_SCHEMA) {
        throw new Error(`Only the ${TEST_SCHEMA} schema can be cleaned.`)
    }
}

export const cleanTestDatabase = async (prisma: PrismaClient): Promise<void> => {
    await prisma.$transaction(async tx => {
        await requireTestSchema(tx)
        await tx.$executeRaw`ALTER TABLE credit_movement DISABLE TRIGGER credit_movement_reject_truncate`
        await tx.$executeRaw`ALTER TABLE negotiation_event DISABLE TRIGGER negotiation_event_reject_truncate`
        await tx.$executeRaw`
            TRUNCATE treasury_payment, disbursement_attempt, outbox_message, idempotency_record,
                negotiation_event, credit_movement, negotiation_invoice, negotiation, invoice,
                holiday, rate_tier, credit_line, user_account, payer, supplier`
        await tx.$executeRaw`ALTER TABLE credit_movement ENABLE TRIGGER credit_movement_reject_truncate`
        await tx.$executeRaw`ALTER TABLE negotiation_event ENABLE TRIGGER negotiation_event_reject_truncate`
    })
}

export const waitForBlockedTransaction = async (prisma: PrismaClient): Promise<void> => {
    let blockedLocks = 0
    while (blockedLocks === 0) {
        const [result] = await prisma.$queryRaw<{ count: number }[]>`
            SELECT count(*)::int AS count FROM pg_locks WHERE NOT granted`
        blockedLocks = result?.count ?? 0
    }
}
