import { Injectable, OnModuleDestroy } from '@nestjs/common'
import { PrismaClient } from '@prisma/client'
import { EnvironmentVariables } from '../config/environment-variables'

export const TRANSACTION_LIMITS = { maxWait: 2_000, timeout: 5_000 }

const createBoundedDatabaseUrl = (environment: EnvironmentVariables): string => {
    const url = new URL(environment.DATABASE_URL)
    url.searchParams.set('connection_limit', String(environment.DATABASE_CONNECTION_LIMIT))
    url.searchParams.set('pool_timeout', String(environment.DATABASE_POOL_TIMEOUT_SECONDS))
    url.searchParams.set('connect_timeout', String(environment.DATABASE_CONNECT_TIMEOUT_SECONDS))
    return url.toString()
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
    constructor(environment: EnvironmentVariables) {
        super({ datasourceUrl: createBoundedDatabaseUrl(environment), errorFormat: 'minimal' })
    }

    async onModuleDestroy(): Promise<void> {
        await this.$disconnect()
    }
}
