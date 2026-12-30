import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { DomainError } from '../common/errors/domain-error'
import { AuthenticatedRequest } from './authenticated-user'
import { IS_PUBLIC_KEY } from './public.decorator'
import { TokenService } from './token.service'

const BEARER_PATTERN = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i

@Injectable()
export class JwtAuthGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly tokenService: TokenService,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ])
        if (isPublic) {
            return true
        }

        const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
        const token = BEARER_PATTERN.exec(request.headers.authorization ?? '')?.[1]
        request.user = token ? await this.tokenService.readToken(token) : undefined
        if (!request.user) {
            throw new DomainError('UNAUTHENTICATED')
        }
        return true
    }
}
