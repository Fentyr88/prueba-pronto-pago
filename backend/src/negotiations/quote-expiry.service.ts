import { randomUUID } from 'node:crypto'
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { NegotiationStatus, Prisma } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import { runWithCorrelationId } from '../common/correlation/correlation-context'
import { PeriodicTask, startPeriodicTask } from '../common/periodic-task'
import { PrismaService, TRANSACTION_LIMITS } from '../prisma/prisma.service'
import { SYSTEM_ACTOR, toStatusEvent } from './negotiations.mapper'

const EXPIRY_INTERVAL_MILLISECONDS = 60 * 1000
const MAX_QUOTES_PER_RUN = 500

@Injectable()
export class QuoteExpiryService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(QuoteExpiryService.name)
    private task?: PeriodicTask

    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
    ) {}

    onModuleInit(): void {
        this.task = startPeriodicTask({
            intervalMilliseconds: EXPIRY_INTERVAL_MILLISECONDS,
            failureEvent: 'quote_expiry_failed',
            logger: this.logger,
            run: () => this.expireOverdueQuotes(),
        })
    }

    async onModuleDestroy(): Promise<void> {
        await this.task?.stop()
    }

    async expireOverdueQuotes(): Promise<void> {
        await runWithCorrelationId(randomUUID(), async () => {
            const expiredQuotes = await this.prisma.$transaction(
                tx => this.expireBatch(tx),
                TRANSACTION_LIMITS,
            )
            if (expiredQuotes > 0) {
                this.logger.log({ event: 'quotes_expired', expiredQuotes })
            }
        })
    }

    private async expireBatch(tx: Prisma.TransactionClient): Promise<number> {
        const occurredAt = this.clock.now()
        const quotes = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM negotiation WHERE status = 'QUOTED' AND expires_at <= ${occurredAt}
            ORDER BY quoted_at, id LIMIT ${MAX_QUOTES_PER_RUN}
            FOR NO KEY UPDATE SKIP LOCKED`
        const event = toStatusEvent({
            from: NegotiationStatus.QUOTED,
            to: NegotiationStatus.EXPIRED,
            actor: SYSTEM_ACTOR,
            occurredAt,
        })

        await tx.negotiation.updateMany({
            where: { id: { in: quotes.map(quote => quote.id) }, status: NegotiationStatus.QUOTED },
            data: { status: NegotiationStatus.EXPIRED },
        })
        await tx.negotiationEvent.createMany({
            data: quotes.map(({ id }) => ({ ...event, negotiationId: id })),
        })
        return quotes.length
    }
}
