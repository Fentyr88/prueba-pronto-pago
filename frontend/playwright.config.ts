import { defineConfig, devices } from '@playwright/test'

const FRONTEND_URL = 'http://localhost:4200'
const SMOKE_FILE = 'smoke.spec.ts'

export default defineConfig({
    testDir: 'e2e',
    fullyParallel: true,
    forbidOnly: true,
    reporter: 'list',
    use: { baseURL: FRONTEND_URL, channel: 'chrome' },
    projects: [
        {
            name: 'desktop',
            testIgnore: SMOKE_FILE,
            use: { ...devices['Desktop Chrome'], channel: 'chrome', timezoneId: 'America/Bogota' },
        },
        {
            name: 'mobile',
            testIgnore: SMOKE_FILE,
            use: { ...devices['Pixel 7'], channel: 'chrome', timezoneId: 'Asia/Tokyo' },
        },
        { name: 'smoke', testMatch: SMOKE_FILE },
    ],
    webServer: {
        command: 'pnpm run start:dev',
        url: FRONTEND_URL,
        reuseExistingServer: true,
        timeout: 120_000,
    },
})
