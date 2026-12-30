import { Controller, Get, Query } from '@nestjs/common'
import {
    ApiBadRequestResponse,
    ApiForbiddenResponse,
    ApiOkResponse,
    ApiOperation,
    ApiTags,
    ApiUnauthorizedResponse,
} from '@nestjs/swagger'
import type { SupplierUser } from '../auth/authenticated-user'
import { CurrentUser } from '../auth/current-user.decorator'
import { Roles } from '../auth/roles.decorator'
import { ErrorResponse } from '../common/errors/error-response.dto'
import { InvoicePage } from './dto/invoice-page.dto'
import { ListInvoicesQuery } from './dto/list-invoices-query.dto'
import { InvoicesService } from './invoices.service'

@ApiTags('invoices')
@Controller('invoices')
export class InvoicesController {
    constructor(private readonly invoicesService: InvoicesService) {}

    @Get()
    @Roles('SUPPLIER')
    @ApiOperation({ summary: 'List the invoices of the supplier with their eligibility' })
    @ApiOkResponse({ type: InvoicePage })
    @ApiBadRequestResponse({ type: ErrorResponse, description: 'VALIDATION_FAILED' })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN' })
    listInvoices(
        @CurrentUser() { supplierId }: SupplierUser,
        @Query() query: ListInvoicesQuery,
    ): Promise<InvoicePage> {
        return this.invoicesService.listInvoices(supplierId, query)
    }
}
