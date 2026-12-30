import { PrismaClient } from '@prisma/client'
import { isUUID } from 'class-validator'
import { runDatabaseCommand } from './run-database-command'

const redeliverMessage = async (prisma: PrismaClient): Promise<void> => {
    const negotiationId = process.argv[2]
    if (!isUUID(negotiationId)) {
        throw new Error('Usage: pnpm outbox:redeliver <negotiationId>')
    }

    const { count } = await prisma.outboxMessage.updateMany({
        where: { negotiationId },
        data: { processedAt: null, leaseExpiresAt: null },
    })
    if (count === 0) {
        throw new Error('The negotiation has no payment message.')
    }
    process.stdout.write(`${negotiationId} is pending again\n`)
}

void runDatabaseCommand(redeliverMessage)
