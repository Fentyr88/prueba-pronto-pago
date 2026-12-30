import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/auth/password-hash'
import { CREDIT_LINES, HOLIDAYS, INVOICES, PAYERS, RATE_TIERS, SUPPLIERS, USERS } from './seed-data'

const skipDuplicates = true

export const seedDatabase = async (prisma: PrismaClient, userPassword: string): Promise<void> => {
    const users = await Promise.all(
        USERS.map(async user => ({ ...user, passwordHash: await hashPassword(userPassword) })),
    )

    await prisma.$transaction([
        prisma.payer.createMany({ data: PAYERS, skipDuplicates }),
        prisma.creditLine.createMany({ data: CREDIT_LINES, skipDuplicates }),
        prisma.supplier.createMany({ data: SUPPLIERS, skipDuplicates }),
        prisma.userAccount.createMany({ data: users, skipDuplicates }),
        prisma.rateTier.createMany({ data: RATE_TIERS, skipDuplicates }),
        prisma.holiday.createMany({ data: HOLIDAYS, skipDuplicates }),
        prisma.invoice.createMany({ data: INVOICES, skipDuplicates }),
    ])
}
