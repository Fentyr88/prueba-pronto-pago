import { Module } from '@nestjs/common'
import { AuthModule } from './auth/auth.module'
import { ClockModule } from './common/clock/clock.module'
import { IdempotencyModule } from './common/idempotency/idempotency.module'
import { ConfigModule } from './config/config.module'
import { CreditLinesModule } from './credit-lines/credit-lines.module'
import { DisbursementsModule } from './disbursements/disbursements.module'
import { HealthModule } from './health/health.module'
import { InvoicesModule } from './invoices/invoices.module'
import { NegotiationsModule } from './negotiations/negotiations.module'
import { PrismaModule } from './prisma/prisma.module'

@Module({
    imports: [
        ConfigModule,
        ClockModule,
        PrismaModule,
        IdempotencyModule,
        AuthModule,
        HealthModule,
        InvoicesModule,
        CreditLinesModule,
        NegotiationsModule,
        DisbursementsModule,
    ],
})
export class AppModule {}
