import { Prisma } from '@prisma/client'
import { ANNEX_A_RATE_TIERS } from '../../test/setup/annex-a-rate-tiers'
import { findAnnualRate } from './rate-tier'

describe('findAnnualRate', () => {
    it.each([
        [10, '0.0900'],
        [30, '0.0900'],
        [31, '0.1050'],
        [60, '0.1050'],
        [61, '0.1200'],
        [90, '0.1200'],
        [91, '0.1350'],
        [120, '0.1350'],
    ])('findAnnualRate_whenTermIs_%i_returns_%s', (termDays, expected) => {
        const annualRate = findAnnualRate(termDays, ANNEX_A_RATE_TIERS)

        expect(annualRate?.toFixed(4)).toBe(expected)
    })

    it.each([9, 121])('findAnnualRate_whenTermIs_%i_returnsNoRate', termDays => {
        const annualRate = findAnnualRate(termDays, ANNEX_A_RATE_TIERS)

        expect(annualRate).toBeUndefined()
    })

    it('findAnnualRate_whenTableChanges_usesTheReceivedTable', () => {
        const otherTable = [
            { minTermDays: 1, maxTermDays: 400, annualRate: new Prisma.Decimal('0.2000') },
        ]

        const annualRate = findAnnualRate(45, otherTable)

        expect(annualRate?.toFixed(4)).toBe('0.2000')
    })
})
