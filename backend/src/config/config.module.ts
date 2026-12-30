import { Global, Module } from '@nestjs/common'
import { validateEnvironment } from './env.validation'
import { loadRootEnvironment } from './environment-file'
import { EnvironmentVariables } from './environment-variables'

@Global()
@Module({
    providers: [
        {
            provide: EnvironmentVariables,
            useFactory: (): EnvironmentVariables => {
                loadRootEnvironment()
                return validateEnvironment(process.env)
            },
        },
    ],
    exports: [EnvironmentVariables],
})
export class ConfigModule {}
