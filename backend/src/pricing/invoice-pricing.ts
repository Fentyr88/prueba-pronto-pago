import { Prisma } from '@prisma/client'

const DAYS_PER_YEAR = 360
const FEE_RATE = new Prisma.Decimal('0.005')
const MINIMUM_FEE = new Prisma.Decimal('2.00')
const MONEY_DECIMALS = 2

export interface PricingInput {
    amount: Prisma.Decimal
    termDays: number
    annualRate: Prisma.Decimal
}

export interface PricingTotals {
    amount: Prisma.Decimal
    discount: Prisma.Decimal
    fee: Prisma.Decimal
    net: Prisma.Decimal
}

export type InvoicePricing = PricingInput & PricingTotals

const roundMoney = (value: Prisma.Decimal): Prisma.Decimal =>
    value.toDecimalPlaces(MONEY_DECIMALS, Prisma.Decimal.ROUND_HALF_UP)

export const calculateInvoicePricing = ({
    amount,
    termDays,
    annualRate,
}: PricingInput): InvoicePricing => {
    const discount = roundMoney(amount.times(annualRate).times(termDays).dividedBy(DAYS_PER_YEAR))
    const fee = Prisma.Decimal.max(MINIMUM_FEE, roundMoney(amount.times(FEE_RATE)))
    const net = amount.minus(discount).minus(fee)

    return { amount, termDays, annualRate, discount, fee, net }
}

export const calculatePricingTotals = (pricings: readonly PricingTotals[]): PricingTotals => {
    const addAll = (field: keyof PricingTotals): Prisma.Decimal =>
        pricings.reduce((total, pricing) => total.plus(pricing[field]), new Prisma.Decimal(0))

    return {
        amount: addAll('amount'),
        discount: addAll('discount'),
        fee: addAll('fee'),
        net: addAll('net'),
    }
}
