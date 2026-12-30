import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { UserRole } from '@prisma/client'
import { DomainError } from '../common/errors/domain-error'
import { AuthenticatedRequest } from './authenticated-user'
import { IS_PUBLIC_KEY } from './public.decorator'
import { ALLOWED_ROLES_KEY } from './roles.decorator'

@Injectable()
export class RolesGuard implements CanActivate {
    constructor(private readonly reflector: Reflector) {}

    canActivate(context: ExecutionContext): boolean {
        const targets = [context.getHandler(), context.getClass()]
        if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, targets)) {
            return true
        }

        const allowedRoles =
            this.reflector.getAllAndOverride<UserRole[] | undefined>(ALLOWED_ROLES_KEY, targets) ??
            []
        const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>()
        if (!user || !allowedRoles.includes(user.role)) {
            throw new DomainError('FORBIDDEN')
        }
        return true
    }
}
