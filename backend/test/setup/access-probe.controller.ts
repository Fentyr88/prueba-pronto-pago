import { Controller, Get, Post, Req } from '@nestjs/common'
import type { AuthenticatedRequest, AuthenticatedUser } from '../../src/auth/authenticated-user'
import { Roles } from '../../src/auth/roles.decorator'

@Controller('access-probe')
export class AccessProbeController {
    @Get('supplier')
    @Roles('SUPPLIER')
    readAsSupplier(@Req() request: AuthenticatedRequest): AuthenticatedUser | undefined {
        return request.user
    }

    @Post('supplier')
    @Roles('SUPPLIER')
    writeAsSupplier(): { written: boolean } {
        return { written: true }
    }

    @Get('operator')
    @Roles('OPERATOR')
    readAsOperator(): { read: boolean } {
        return { read: true }
    }

    @Get('both')
    @Roles('SUPPLIER', 'OPERATOR')
    readAsAnyRole(): { read: boolean } {
        return { read: true }
    }

    @Get('undeclared')
    readWithoutDeclaredRoles(): { read: boolean } {
        return { read: true }
    }
}
