import { Module } from '@nestjs/common'
import { AuthModule } from './auth/auth.module'
import { ClockModule } from './common/clock/clock.module'
import { ConfigModule } from './config/config.module'
import { HealthModule } from './health/health.module'
import { PrismaModule } from './prisma/prisma.module'

@Module({ imports: [ConfigModule, ClockModule, PrismaModule, AuthModule, HealthModule] })
export class AppModule {}
