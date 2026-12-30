import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { PrismaService } from '../../prisma/prisma.service'

const CLEANUP_INTERVAL_MILLISECONDS = 60 * 60 * 1000

@Injectable()
export class IdempotencyCleanupService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(IdempotencyCleanupService.name)
    private timer?: NodeJS.Timeout

    constructor(private readonly prisma: PrismaService) {}

    onModuleInit(): void {
        this.timer = setInterval(() => {
            this.deleteExpiredRecords().catch((error: unknown) => {
                const errorName = error instanceof Error ? error.name : 'UnknownError'
                this.logger.error({ event: 'idempotency_cleanup_failed', errorName })
            })
        }, CLEANUP_INTERVAL_MILLISECONDS)
    }

    onModuleDestroy(): void {
        clearInterval(this.timer)
    }

    async deleteExpiredRecords(): Promise<void> {
        await this.prisma.idempotencyRecord.deleteMany({ where: { expiresAt: { lt: new Date() } } })
    }
}
