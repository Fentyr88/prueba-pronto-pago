import { Prisma, PrismaClient } from '@prisma/client'
import { runDatabaseCommand } from './run-database-command'

const WITHOUT_NEGOTIATION = 'without-negotiation'

interface ExecutedPayment {
    negotiationId: string | null
    amount: Prisma.Decimal
}

const listPayments = async (prisma: PrismaClient): Promise<void> => {
    const payments = await prisma.$queryRaw<ExecutedPayment[]>`
        SELECT n.id AS "negotiationId", t.amount
        FROM treasury_payment t
        LEFT JOIN negotiation n ON t.reference LIKE n.payment_reference || '%'
        ORDER BY t.executed_at, t.id`
    const amountsByNegotiation = new Map<string, string[]>()
    for (const { negotiationId, amount } of payments) {
        const owner = negotiationId ?? WITHOUT_NEGOTIATION
        const amounts = amountsByNegotiation.get(owner) ?? []
        amountsByNegotiation.set(owner, [...amounts, amount.toFixed(2)])
    }

    for (const [owner, amounts] of amountsByNegotiation) {
        process.stdout.write(`${owner} payments=${amounts.length} amounts=${amounts.join(',')}\n`)
    }
    const hasRepeatedPayments = [...amountsByNegotiation.values()].some(
        amounts => amounts.length > 1,
    )
    if (hasRepeatedPayments || amountsByNegotiation.has(WITHOUT_NEGOTIATION)) {
        throw new Error('Every payment must belong to one negotiation, with one payment each.')
    }
}

void runDatabaseCommand(listPayments)
