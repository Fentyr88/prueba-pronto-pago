import { CustomDecorator, SetMetadata } from '@nestjs/common'
import { UserRole } from '@prisma/client'

export const ALLOWED_ROLES_KEY = 'allowedRoles'

export const Roles = (...roles: UserRole[]): CustomDecorator =>
    SetMetadata(ALLOWED_ROLES_KEY, roles)
