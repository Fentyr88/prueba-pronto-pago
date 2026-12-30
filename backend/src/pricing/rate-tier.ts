import { Prisma } from '@prisma/client'

export interface RateTier {
    minTermDays: number
    maxTermDays: number
    annualRate: Prisma.Decimal
}

export const findAnnualRate = (
    termDays: number,
    rateTiers: readonly RateTier[],
): Prisma.Decimal | undefined =>
    rateTiers.find(tier => termDays >= tier.minTermDays && termDays <= tier.maxTermDays)?.annualRate
