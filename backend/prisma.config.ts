import { defineConfig } from 'prisma/config'
import { loadRootEnvironment } from './src/config/environment-file'

loadRootEnvironment()

export default defineConfig({
    schema: 'prisma/schema.prisma',
    migrations: {
        path: 'prisma/migrations',
        seed: 'tsx prisma/seed.ts',
    },
})
