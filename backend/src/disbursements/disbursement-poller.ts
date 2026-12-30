import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { PeriodicTask, startPeriodicTask } from '../common/periodic-task'
import { DisbursementsService } from './disbursements.service'

const POLLING_INTERVAL_MILLISECONDS = 2_000

@Injectable()
export class DisbursementPoller implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(DisbursementPoller.name)
    private task?: PeriodicTask

    constructor(private readonly disbursementsService: DisbursementsService) {}

    onModuleInit(): void {
        this.task = startPeriodicTask({
            intervalMilliseconds: POLLING_INTERVAL_MILLISECONDS,
            failureEvent: 'disbursement_polling_failed',
            logger: this.logger,
            run: () => this.disbursementsService.processPendingMessages(),
        })
    }

    async onModuleDestroy(): Promise<void> {
        await this.task?.stop()
    }
}
