import { Injectable } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { UserRole } from '@prisma/client'
import { AuthenticatedUser } from './authenticated-user'

export const TOKEN_ALGORITHM = 'HS256'
export const TOKEN_ISSUER = 'early-payment-api'
export const TOKEN_AUDIENCE = 'early-payment-web'
export const TOKEN_LIFETIME_SECONDS = 1_800

interface TokenClaims {
    sub?: unknown
    role?: unknown
    supplierId?: unknown
}

const toAuthenticatedUser = ({
    sub,
    role,
    supplierId,
}: TokenClaims): AuthenticatedUser | undefined => {
    if (typeof sub !== 'string') {
        return undefined
    }
    if (role === UserRole.SUPPLIER && typeof supplierId === 'string') {
        return { id: sub, role, supplierId }
    }
    return role === UserRole.OPERATOR ? { id: sub, role, supplierId: null } : undefined
}

@Injectable()
export class TokenService {
    constructor(private readonly jwtService: JwtService) {}

    issueToken({ id, role, supplierId }: AuthenticatedUser): Promise<string> {
        return this.jwtService.signAsync({ role, supplierId }, { subject: id })
    }

    async readToken(token: string): Promise<AuthenticatedUser | undefined> {
        const claims = await this.jwtService.verifyAsync<TokenClaims>(token).catch(() => undefined)
        return claims && toAuthenticatedUser(claims)
    }
}
