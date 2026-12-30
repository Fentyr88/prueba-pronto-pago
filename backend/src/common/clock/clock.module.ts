import { Global, Module } from '@nestjs/common'
import { EnvironmentVariables } from '../../config/environment-variables'
import { ClockService } from './clock.service'

@Global()
@Module({
    providers: [
        {
            provide: ClockService,
            inject: [EnvironmentVariables],
            useFactory: (environment: EnvironmentVariables): ClockService =>
                new ClockService(environment.BUSINESS_CLOCK_START),
        },
    ],
    exports: [ClockService],
})
export class ClockModule {}
