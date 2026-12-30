import { Prisma } from '@prisma/client'
import { ANNEX_A_RATE_TIERS } from '../../test/setup/annex-a-rate-tiers'
import { calculateTermDays } from './business-date'
import {
    calculateInvoicePricing,
    calculatePricingTotals,
    InvoicePricing,
    PricingTotals,
} from './invoice-pricing'
import { findAnnualRate } from './rate-tier'

const VALUE_DATE = '2026-03-02'

const priceInvoice = (amount: string, dueDate: string): InvoicePricing => {
    const termDays = calculateTermDays(VALUE_DATE, dueDate)
    const annualRate = findAnnualRate(termDays, ANNEX_A_RATE_TIERS)
    if (!annualRate) {
        throw new Error('The test invoice needs a term with a rate.')
    }
    return calculateInvoicePricing({ amount: new Prisma.Decimal(amount), termDays, annualRate })
}

const toMoneyText = ({ amount, discount, fee, net }: PricingTotals): Record<string, string> => ({
    amount: amount.toFixed(2),
    discount: discount.toFixed(2),
    fee: fee.toFixed(2),
    net: net.toFixed(2),
})

describe('calculateInvoicePricing', () => {
    it.each([
        [
            'INV-001',
            {
                dueDate: '2026-04-16',
                termDays: 45,
                annualRate: '0.1050',
                money: { amount: '10000.00', discount: '131.25', fee: '50.00', net: '9818.75' },
            },
        ],
        [
            'INV-002',
            {
                dueDate: '2026-04-01',
                termDays: 30,
                annualRate: '0.0900',
                money: { amount: '2500.50', discount: '18.75', fee: '12.50', net: '2469.25' },
            },
        ],
        [
            'INV-004',
            {
                dueDate: '2026-03-12',
                termDays: 10,
                annualRate: '0.0900',
                money: { amount: '200.00', discount: '0.50', fee: '2.00', net: '197.50' },
            },
        ],
        [
            'INV-003',
            {
                dueDate: '2026-04-01',
                termDays: 30,
                annualRate: '0.0900',
                money: { amount: '1006.00', discount: '7.55', fee: '5.03', net: '993.42' },
            },
        ],
        [
            'INV-010',
            {
                dueDate: '2026-04-20',
                termDays: 49,
                annualRate: '0.1050',
                money: { amount: '7500.00', discount: '107.19', fee: '37.50', net: '7355.31' },
            },
        ],
        [
            'INV-009',
            {
                dueDate: '2026-06-10',
                termDays: 100,
                annualRate: '0.1350',
                money: { amount: '12000.00', discount: '450.00', fee: '60.00', net: '11490.00' },
            },
        ],
    ])(
        'calculateInvoicePricing_when_%s_matchesTheReferenceVector',
        (_id, { dueDate, termDays, annualRate, money }) => {
            const pricing = priceInvoice(money.amount, dueDate)

            expect(pricing.termDays).toBe(termDays)
            expect(pricing.annualRate.toFixed(4)).toBe(annualRate)
            expect(toMoneyText(pricing)).toEqual(money)
        },
    )

    it.each([
        ['400.00', '2.00'],
        ['401.00', '2.01'],
    ])('calculateInvoicePricing_whenAmountIs_%s_chargesFeeOf_%s', (amount, expectedFee) => {
        const pricing = priceInvoice(amount, '2026-04-01')

        expect(pricing.fee.toFixed(2)).toBe(expectedFee)
    })

    it('calculateInvoicePricing_whenAmountIsTheLargestStored_staysExact', () => {
        const pricing = priceInvoice('999999999999.99', '2026-06-30')

        expect(pricing.termDays).toBe(120)
        expect(toMoneyText(pricing)).toEqual({
            amount: '999999999999.99',
            discount: '45000000000.00',
            fee: '5000000000.00',
            net: '949999999999.99',
        })
    })
})

describe('calculatePricingTotals', () => {
    it('calculatePricingTotals_whenInvoicesWereRounded_addsRoundedValues', () => {
        const pricings = [
            priceInvoice('1006.00', '2026-04-01'),
            priceInvoice('7500.00', '2026-04-20'),
        ]

        const totals = calculatePricingTotals(pricings)

        expect(toMoneyText(totals)).toEqual({
            amount: '8506.00',
            discount: '114.74',
            fee: '42.53',
            net: '8348.73',
        })
    })
})
