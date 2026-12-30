import { defineConfig } from 'prisma/config'
import { loadRootEnvironment } from './prisma/environment'

loadRootEnvironment()

export default defineConfig({
    schema: 'prisma/schema.prisma',
    migrations: {
        path: 'prisma/migrations',
        seed: 'tsx prisma/seed.ts',
    },
})
