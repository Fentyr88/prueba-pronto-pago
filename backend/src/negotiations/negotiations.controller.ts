import { Body, Controller, Post } from '@nestjs/common'
import {
    ApiBadRequestResponse,
    ApiConflictResponse,
    ApiCreatedResponse,
    ApiForbiddenResponse,
    ApiHeader,
    ApiOperation,
    ApiTags,
    ApiUnauthorizedResponse,
    ApiUnprocessableEntityResponse,
} from '@nestjs/swagger'
import type { SupplierUser } from '../auth/authenticated-user'
import { CurrentUser } from '../auth/current-user.decorator'
import { Roles } from '../auth/roles.decorator'
import { ErrorResponse } from '../common/errors/error-response.dto'
import type { IdempotentRequest } from '../common/idempotency/idempotent.decorator'
import { Idempotent } from '../common/idempotency/idempotent.decorator'
import { CreateQuoteRequest } from './dto/create-quote.dto'
import { QuoteResponse } from './dto/quote-response.dto'
import { NegotiationsService } from './negotiations.service'

@ApiTags('negotiations')
@Controller('negotiations')
export class NegotiationsController {
    constructor(private readonly negotiationsService: NegotiationsService) {}

    @Post()
    @Roles('SUPPLIER')
    @ApiOperation({ summary: 'Quote a batch of invoices without reserving anything' })
    @ApiHeader({ name: 'Idempotency-Key', required: true, schema: { format: 'uuid' } })
    @ApiCreatedResponse({ type: QuoteResponse })
    @ApiBadRequestResponse({
        type: ErrorResponse,
        description: 'VALIDATION_FAILED or IDEMPOTENCY_KEY_REQUIRED',
    })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN' })
    @ApiConflictResponse({ type: ErrorResponse, description: 'REQUEST_IN_PROGRESS' })
    @ApiUnprocessableEntityResponse({
        type: ErrorResponse,
        description: 'INVOICES_NOT_ELIGIBLE or IDEMPOTENCY_KEY_REUSED',
    })
    createQuote(
        @CurrentUser() supplier: SupplierUser,
        @Idempotent() request: IdempotentRequest,
        @Body() { invoiceIds }: CreateQuoteRequest,
    ): Promise<QuoteResponse> {
        return this.negotiationsService.createQuote(supplier, request, invoiceIds)
    }
}
