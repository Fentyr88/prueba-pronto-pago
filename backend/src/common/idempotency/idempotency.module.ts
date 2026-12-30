import { Global, Module } from '@nestjs/common'
import { IdempotencyCleanupService } from './idempotency-cleanup.service'
import { IdempotencyService } from './idempotency.service'

@Global()
@Module({
    providers: [IdempotencyService, IdempotencyCleanupService],
    exports: [IdempotencyService],
})
export class IdempotencyModule {}
