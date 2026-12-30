import { InvoiceStatus, Prisma } from '@prisma/client'
import { getIneligibilityReason } from './invoice-eligibility'

const createRateTiers = (annualRate: string) => [
    { minTermDays: 10, maxTermDays: 120, annualRate: new Prisma.Decimal(annualRate) },
]

const ELIGIBLE_INVOICE = {
    status: InvoiceStatus.AVAILABLE,
    isReserved: false,
    amount: '100.00',
    termDays: 10,
    annualRate: '0.0900',
}

describe('getIneligibilityReason', () => {
    it.each([
        ['atTheLowerLimits', {}, null],
        ['atTheLongestTerm', { termDays: 120 }, null],
        [
            'blockedAndReserved',
            { status: InvoiceStatus.BLOCKED, isReserved: true },
            'INVOICE_BLOCKED',
        ],
        [
            'negotiatedAndReserved',
            { status: InvoiceStatus.NEGOTIATED, isReserved: true },
            'INVOICE_ALREADY_NEGOTIATED',
        ],
        [
            'reservedAndBelowTheMinimum',
            { isReserved: true, amount: '99.99' },
            'INVOICE_IN_ACTIVE_NEGOTIATION',
        ],
        ['belowTheMinimum', { amount: '99.99' }, 'AMOUNT_BELOW_MINIMUM'],
        ['belowTheMinimumAndTooShort', { amount: '99.99', termDays: 9 }, 'AMOUNT_BELOW_MINIMUM'],
        ['tooShort', { termDays: 9 }, 'TERM_TOO_SHORT'],
        ['alreadyDue', { termDays: -1 }, 'TERM_TOO_SHORT'],
        ['tooLong', { termDays: 121 }, 'TERM_TOO_LONG'],
        ['consumedByTheDiscount', { termDays: 120, annualRate: '3.0000' }, 'NET_NOT_POSITIVE'],
    ])(
        'getIneligibilityReason_whenInvoiceIs_%s_returnsTheFirstReason',
        (_name, change, expected) => {
            const { annualRate, amount, ...invoice } = { ...ELIGIBLE_INVOICE, ...change }

            const reason = getIneligibilityReason(
                { ...invoice, amount: new Prisma.Decimal(amount) },
                createRateTiers(annualRate),
            )

            expect(reason).toBe(expected)
        },
    )
})
