import { randomUUID, scryptSync } from 'node:crypto'
import { hashPassword } from './password-hash'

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
