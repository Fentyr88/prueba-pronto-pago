import { Controller, Get, Param } from '@nestjs/common'
import {
    ApiBadRequestResponse,
    ApiNotFoundResponse,
    ApiOkResponse,
    ApiOperation,
    ApiTags,
    ApiUnauthorizedResponse,
} from '@nestjs/swagger'
import type { AuthenticatedUser } from '../auth/authenticated-user'
import { CurrentUser } from '../auth/current-user.decorator'
import { Roles } from '../auth/roles.decorator'
import { ErrorResponse } from '../common/errors/error-response.dto'
import { CreditLinesService } from './credit-lines.service'
import { CreditLineParams } from './dto/credit-line-params.dto'
import { CreditLineResponse } from './dto/credit-line-response.dto'

@ApiTags('credit-lines')
@Controller('credit-lines')
export class CreditLinesController {
    constructor(private readonly creditLinesService: CreditLinesService) {}

    @Get(':payerId')
    @Roles('SUPPLIER', 'OPERATOR')
    @ApiOperation({ summary: 'Get the credit line of a payer' })
    @ApiOkResponse({ type: CreditLineResponse })
    @ApiBadRequestResponse({ type: ErrorResponse, description: 'VALIDATION_FAILED' })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiNotFoundResponse({ type: ErrorResponse, description: 'CREDIT_LINE_NOT_FOUND' })
    getCreditLine(
        @Param() { payerId }: CreditLineParams,
        @CurrentUser() user: AuthenticatedUser,
    ): Promise<CreditLineResponse> {
        return this.creditLinesService.getCreditLine(payerId, user)
    }
}
