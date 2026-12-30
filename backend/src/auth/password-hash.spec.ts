import { randomUUID, scryptSync } from 'node:crypto'
import { hashPassword, UNMATCHABLE_PASSWORD_HASH, verifyPassword } from './password-hash'

const deriveKeyFromStoredParameters = (password: string, storedHash: string): string => {
    const [, cost, blockSize, parallelization, salt] = storedHash.split('$')
    return scryptSync(password, Buffer.from(salt ?? '', 'base64'), 32, {
        N: Number(cost),
        r: Number(blockSize),
        p: Number(parallelization),
        maxmem: 64 * 1024 * 1024,
    }).toString('base64')
}

describe('hashPassword', () => {
    it('hashPassword_whenStored_canBeRecomputedFromItsOwnParameters', async () => {
        const password = randomUUID()

        const storedHash = await hashPassword(password)

        expect(storedHash.split('$')[0]).toBe('scrypt')
        expect(storedHash.split('$')[5]).toBe(deriveKeyFromStoredParameters(password, storedHash))
    })

    it('hashPassword_whenCalledTwice_usesDifferentSalts', async () => {
        const password = randomUUID()

        const [firstHash, secondHash] = await Promise.all([
            hashPassword(password),
            hashPassword(password),
        ])

        expect(firstHash).not.toBe(secondHash)
    })
})

describe('verifyPassword', () => {
    it('verifyPassword_whenPasswordMatches_returnsTrue', async () => {
        const password = randomUUID()
        const storedHash = await hashPassword(password)

        const matches = await verifyPassword(password, storedHash)

        expect(matches).toBe(true)
    })

    it('verifyPassword_whenPasswordDiffers_returnsFalse', async () => {
        const storedHash = await hashPassword(randomUUID())

        const matches = await verifyPassword(randomUUID(), storedHash)

        expect(matches).toBe(false)
    })

    it('verifyPassword_whenHashIsTheUnmatchableOne_returnsFalseWithTheSameCost', async () => {
        const storedHash = await hashPassword(randomUUID())

        const matches = await verifyPassword(randomUUID(), UNMATCHABLE_PASSWORD_HASH)

        expect(matches).toBe(false)
        expect(UNMATCHABLE_PASSWORD_HASH.split('$').slice(0, 4)).toEqual(
            storedHash.split('$').slice(0, 4),
        )
    })
})
