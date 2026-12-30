import { Injectable } from '@nestjs/common'
import { DomainError } from '../common/errors/domain-error'
import { PrismaService } from '../prisma/prisma.service'
import { LoginRequest } from './dto/login-request.dto'
import { LoginResponse } from './dto/login-response.dto'
import { UNMATCHABLE_PASSWORD_HASH, verifyPassword } from './password-hash'
import { TOKEN_LIFETIME_SECONDS, TokenService } from './token.service'

@Injectable()
export class AuthService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly tokenService: TokenService,
    ) {}

    async login({ email, password }: LoginRequest): Promise<LoginResponse> {
        const user = await this.prisma.userAccount.findUnique({
            where: { email: email.toLowerCase() },
            select: { id: true, email: true, passwordHash: true, role: true, supplierId: true },
        })
        const passwordMatches = await verifyPassword(
            password,
            user?.passwordHash ?? UNMATCHABLE_PASSWORD_HASH,
        )
        if (!user || !passwordMatches) {
            throw new DomainError('INVALID_CREDENTIALS')
        }

        return {
            accessToken: await this.tokenService.issueToken(user),
            expiresInSeconds: TOKEN_LIFETIME_SECONDS,
            user: { email: user.email, role: user.role, supplierId: user.supplierId },
        }
    }
}
