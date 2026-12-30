import { Prisma } from '@prisma/client'

export const ANNEX_A_RATE_TIERS = [
    { minTermDays: 10, maxTermDays: 30, annualRate: new Prisma.Decimal('0.0900') },
    { minTermDays: 31, maxTermDays: 60, annualRate: new Prisma.Decimal('0.1050') },
    { minTermDays: 61, maxTermDays: 90, annualRate: new Prisma.Decimal('0.1200') },
    { minTermDays: 91, maxTermDays: 120, annualRate: new Prisma.Decimal('0.1350') },
]
