export class TreasuryTransientError extends Error {
    override readonly name = 'TreasuryTransientError'
}

export class TreasuryRejectionError extends Error {
    override readonly name = 'TreasuryRejectionError'
}
