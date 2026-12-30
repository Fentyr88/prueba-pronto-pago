import { PrismaClient } from '@prisma/client'
import { loadRootEnvironment, requireEnvironmentVariable } from '../src/config/environment-file'
import { seedDatabase } from './seed-database'

const runSeed = async (): Promise<void> => {
    loadRootEnvironment()
    const userPassword = requireEnvironmentVariable('SEED_USER_PASSWORD')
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
