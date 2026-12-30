import { PrismaClient } from '@prisma/client'
import { PASSWORD_PATTERN, PASSWORD_RULE } from '../src/auth/credential-patterns'
import { loadRootEnvironment, requireEnvironmentVariable } from '../src/config/environment-file'
import { seedDatabase } from './seed-database'

const runSeed = async (): Promise<void> => {
    loadRootEnvironment()
    const userPassword = requireEnvironmentVariable('SEED_USER_PASSWORD')
    if (!PASSWORD_PATTERN.test(userPassword)) {
        throw new Error(`SEED_USER_PASSWORD ${PASSWORD_RULE}`)
    }
    const prisma = new PrismaClient()

    try {
        await seedDatabase(prisma, userPassword)
    } finally {
        await prisma.$disconnect()
    }
}

runSeed().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Seed failed'}\n`)
    process.exitCode = 1
})
