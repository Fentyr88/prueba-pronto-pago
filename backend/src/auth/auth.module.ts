import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { JwtModule, JwtModuleOptions } from '@nestjs/jwt'
import { ThrottlerModule } from '@nestjs/throttler'
import { EnvironmentVariables } from '../config/environment-variables'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { JwtAuthGuard } from './jwt-auth.guard'
import { createRateLimitOptions, RateLimitGuard } from './rate-limit.guard'
import { RolesGuard } from './roles.guard'
import {
    TOKEN_ALGORITHM,
    TOKEN_AUDIENCE,
    TOKEN_ISSUER,
    TOKEN_LIFETIME_SECONDS,
    TokenService,
} from './token.service'

const createJwtOptions = ({ JWT_SECRET }: EnvironmentVariables): JwtModuleOptions => ({
    secret: JWT_SECRET,
    signOptions: {
        algorithm: TOKEN_ALGORITHM,
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        expiresIn: TOKEN_LIFETIME_SECONDS,
    },
    verifyOptions: {
        algorithms: [TOKEN_ALGORITHM],
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
    },
})

@Module({
    imports: [
        JwtModule.registerAsync({ inject: [EnvironmentVariables], useFactory: createJwtOptions }),
        ThrottlerModule.forRootAsync({
            inject: [EnvironmentVariables],
            useFactory: createRateLimitOptions,
        }),
    ],
    controllers: [AuthController],
    providers: [
        AuthService,
        TokenService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
    ],
})
export class AuthModule {}
