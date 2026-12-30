process.env.TZ = 'Asia/Tokyo'

export default {
    preset: 'ts-jest',
    testEnvironment: 'node',
    rootDir: 'src',
    testRegex: '\\.spec\\.ts$',
}
