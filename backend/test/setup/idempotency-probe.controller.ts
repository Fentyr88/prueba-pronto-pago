import { randomUUID } from 'node:crypto'
import { Controller, Post } from '@nestjs/common'
import type { AuthenticatedUser } from '../../src/auth/authenticated-user'
import { CurrentUser } from '../../src/auth/current-user.decorator'
import { Roles } from '../../src/auth/roles.decorator'
import { Idempotent } from '../../src/common/idempotency/idempotent.decorator'
import type { IdempotentRequest } from '../../src/common/idempotency/idempotent.decorator'
import type { IdempotentOperation } from '../../src/common/idempotency/idempotency.service'
import { IdempotencyService } from '../../src/common/idempotency/idempotency.service'

export const createProbeSupplier: IdempotentOperation<object> = tx =>
    tx.supplier.create({ data: { id: `T-${randomUUID().slice(0, 13)}`, name: 'Probe' } })

@Controller('idempotency-probe')
@Roles('SUPPLIER')
export class IdempotencyProbeController {
    operation = createProbeSupplier

    constructor(private readonly idempotencyService: IdempotencyService) {}

    @Post('first')
    runFirst(
        @CurrentUser() user: AuthenticatedUser,
        @Idempotent() request: IdempotentRequest,
    ): Promise<object> {
        return this.idempotencyService.execute(user.id, request, this.operation)
    }

    @Post('second')
    runSecond(
        @CurrentUser() user: AuthenticatedUser,
        @Idempotent() request: IdempotentRequest,
    ): Promise<object> {
        return this.idempotencyService.execute(user.id, request, this.operation)
    }
}
