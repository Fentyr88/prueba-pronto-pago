import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { loadRootEnvironment, requireEnvironmentVariable } from '../../src/config/environment-file'
import { TEST_SCHEMA } from './test-database'

const MIGRATION_TIMEOUT_MILLISECONDS = 60_000

const prepareTestDatabase = (): void => {
    loadRootEnvironment()
    const databaseUrl = new URL(requireEnvironmentVariable('DATABASE_URL'))
    databaseUrl.searchParams.set('schema', TEST_SCHEMA)
    process.env.DATABASE_URL = databaseUrl.toString()

    execFileSync(
        process.execPath,
        [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
        {
            cwd: resolve(__dirname, '../..'),
            stdio: 'pipe',
            timeout: MIGRATION_TIMEOUT_MILLISECONDS,
        },
    )
}

export default prepareTestDatabase
