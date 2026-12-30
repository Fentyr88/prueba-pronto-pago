import { UserRole } from '@prisma/client'
import { Request } from 'express'

export interface AuthenticatedUser {
    id: string
    role: UserRole
    supplierId: string | null
}

export interface SupplierUser extends AuthenticatedUser {
    supplierId: string
}

export interface AuthenticatedRequest extends Request {
    user?: AuthenticatedUser
}
