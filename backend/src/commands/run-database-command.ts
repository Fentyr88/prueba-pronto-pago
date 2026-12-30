import { PrismaClient } from '@prisma/client'
import { loadRootEnvironment } from '../config/environment-file'

export const runDatabaseCommand = async (
    command: (prisma: PrismaClient) => Promise<void>,
): Promise<void> => {
    loadRootEnvironment()
    const prisma = new PrismaClient({ errorFormat: 'minimal' })
    try {
        await command(prisma)
    } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : 'Command failed'}\n`)
        process.exitCode = 1
    } finally {
        await prisma.$disconnect()
    }
}
