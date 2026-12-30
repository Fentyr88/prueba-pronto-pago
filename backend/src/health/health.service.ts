import { setTimeout as delay } from 'node:timers/promises'
import { Injectable } from '@nestjs/common'
import { DomainError } from '../common/errors/domain-error'
import { PrismaService } from '../prisma/prisma.service'

const DATABASE_CHECK_TIMEOUT_MILLISECONDS = 3_000

@Injectable()
export class HealthService {
    constructor(private readonly prisma: PrismaService) {}

    async checkDatabase(): Promise<void> {
        const timer = new AbortController()
        try {
            await Promise.race([
                this.prisma.$queryRaw`SELECT 1`,
                this.rejectAfterTimeout(timer.signal),
            ])
        } finally {
            timer.abort()
        }
    }

    private async rejectAfterTimeout(signal: AbortSignal): Promise<never> {
        await delay(DATABASE_CHECK_TIMEOUT_MILLISECONDS, undefined, { signal })
        throw new DomainError('SERVICE_UNAVAILABLE')
    }
}
