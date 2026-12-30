import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT_ENVIRONMENT_FILE = resolve(__dirname, '../../../.env')

export const loadRootEnvironment = (): void => {
    if (existsSync(ROOT_ENVIRONMENT_FILE)) {
        process.loadEnvFile(ROOT_ENVIRONMENT_FILE)
    }
}

export const requireEnvironmentVariable = (name: string): string => {
    const value = process.env[name]
    if (!value) {
        throw new Error(`${name} is required. Define it in the root .env file.`)
    }
    return value
}
