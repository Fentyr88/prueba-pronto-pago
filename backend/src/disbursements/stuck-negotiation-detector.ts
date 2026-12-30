import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { NegotiationStatus } from '@prisma/client'
import { ClockService } from '../common/clock/clock.service'
import { runWithCorrelationId } from '../common/correlation/correlation-context'
import { PeriodicTask, startPeriodicTask } from '../common/periodic-task'
import { EnvironmentVariables } from '../config/environment-variables'
import { toBusinessDate } from '../pricing/business-date'
import { PrismaService } from '../prisma/prisma.service'

const MILLISECONDS_PER_MINUTE = 60_000
const DETECTION_INTERVAL_MILLISECONDS = MILLISECONDS_PER_MINUTE
const MAX_NEGOTIATIONS_PER_RUN = 100

@Injectable()
export class StuckNegotiationDetector implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(StuckNegotiationDetector.name)
    private task?: PeriodicTask

    constructor(
        private readonly prisma: PrismaService,
        private readonly clock: ClockService,
        private readonly environment: EnvironmentVariables,
    ) {}

    onModuleInit(): void {
        this.task = startPeriodicTask({
            intervalMilliseconds: DETECTION_INTERVAL_MILLISECONDS,
            failureEvent: 'stuck_negotiation_detection_failed',
            logger: this.logger,
            run: () => this.warnAboutStuckNegotiations(),
        })
    }

    async onModuleDestroy(): Promise<void> {
        await this.task?.stop()
    }

    async warnAboutStuckNegotiations(): Promise<void> {
        for (const { id: negotiationId, events } of await this.findStuckNegotiations()) {
            for (const { recordedAt: lastEventAt, correlationId } of events) {
                runWithCorrelationId(correlationId, () => {
                    this.logger.warn({ event: 'negotiation_stuck', negotiationId, lastEventAt })
                })
            }
        }
    }

    private findStuckNegotiations() {
        const allowedMilliseconds =
            this.environment.STUCK_NEGOTIATION_MINUTES * MILLISECONDS_PER_MINUTE
        const stuckSince = new Date(Date.now() - allowedMilliseconds)
        const today = new Date(toBusinessDate(this.clock.now()))
        return this.prisma.negotiation.findMany({
            where: {
                status: NegotiationStatus.DISBURSING,
                events: { none: { recordedAt: { gt: stuckSince } } },
                outboxMessages: {
                    none: { OR: [{ availableAt: { gt: stuckSince } }, { payOn: { gt: today } }] },
                },
            },
            select: {
                id: true,
                events: {
                    select: { recordedAt: true, correlationId: true },
                    orderBy: { id: 'desc' },
                    take: 1,
                },
            },
            orderBy: [{ quotedAt: 'asc' }, { id: 'asc' }],
            take: MAX_NEGOTIATIONS_PER_RUN,
        })
    }
}
