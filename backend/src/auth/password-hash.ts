import { randomBytes, scrypt, ScryptOptions } from 'node:crypto'

const ALGORITHM = 'scrypt'
const COST = 32_768
const BLOCK_SIZE = 8
const PARALLELIZATION = 3
const MAX_MEMORY_BYTES = 64 * 1024 * 1024
const SALT_BYTES = 16
const KEY_BYTES = 32

const deriveKey = (password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> =>
    new Promise((resolve, reject) => {
        scrypt(password, salt, KEY_BYTES, options, (error, key) =>
            error ? reject(error) : resolve(key),
        )
    })

export const hashPassword = async (password: string): Promise<string> => {
    const salt = randomBytes(SALT_BYTES)
    const key = await deriveKey(password, salt, {
        N: COST,
        r: BLOCK_SIZE,
        p: PARALLELIZATION,
        maxmem: MAX_MEMORY_BYTES,
    })
    return [
        ALGORITHM,
        COST,
        BLOCK_SIZE,
        PARALLELIZATION,
        salt.toString('base64'),
        key.toString('base64'),
    ].join('$')
}
