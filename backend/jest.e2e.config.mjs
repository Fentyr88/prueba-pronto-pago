export default {
    preset: 'ts-jest',
    testEnvironment: 'node',
    rootDir: 'test',
    testRegex: '\\.e2e-spec\\.ts$',
    globalSetup: '<rootDir>/setup/prepare-test-database.ts',
    testTimeout: 15_000,
}
