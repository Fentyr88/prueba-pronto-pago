import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { PeriodicTask, startPeriodicTask } from '../periodic-task'
import { PrismaService } from '../../prisma/prisma.service'

const CLEANUP_INTERVAL_MILLISECONDS = 60 * 60 * 1000

@Injectable()
export class IdempotencyCleanupService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(IdempotencyCleanupService.name)
    private task?: PeriodicTask

    constructor(private readonly prisma: PrismaService) {}

    onModuleInit(): void {
        this.task = startPeriodicTask({
            intervalMilliseconds: CLEANUP_INTERVAL_MILLISECONDS,
            failureEvent: 'idempotency_cleanup_failed',
            logger: this.logger,
            run: () => this.deleteExpiredRecords(),
        })
    }

    async onModuleDestroy(): Promise<void> {
        await this.task?.stop()
    }

    async deleteExpiredRecords(): Promise<void> {
        await this.prisma.idempotencyRecord.deleteMany({ where: { expiresAt: { lt: new Date() } } })
    }
}
