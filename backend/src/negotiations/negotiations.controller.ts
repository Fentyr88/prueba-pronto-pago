import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common'
import {
    ApiAcceptedResponse,
    ApiBadRequestResponse,
    ApiConflictResponse,
    ApiCreatedResponse,
    ApiForbiddenResponse,
    ApiHeader,
    ApiNotFoundResponse,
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
import { ConfirmedNegotiation } from './dto/confirmed-negotiation.dto'
import { CreateQuoteRequest } from './dto/create-quote.dto'
import { NegotiationParams } from './dto/negotiation-params.dto'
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

    @Post(':id/confirm')
    @Roles('SUPPLIER')
    @HttpCode(HttpStatus.ACCEPTED)
    @ApiOperation({ summary: 'Confirm a quote and reserve its credit and invoices' })
    @ApiHeader({ name: 'Idempotency-Key', required: true, schema: { format: 'uuid' } })
    @ApiAcceptedResponse({ type: ConfirmedNegotiation })
    @ApiBadRequestResponse({
        type: ErrorResponse,
        description: 'VALIDATION_FAILED or IDEMPOTENCY_KEY_REQUIRED',
    })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN' })
    @ApiNotFoundResponse({ type: ErrorResponse, description: 'NEGOTIATION_NOT_FOUND' })
    @ApiConflictResponse({
        type: ErrorResponse,
        description:
            'QUOTE_EXPIRED, NEGOTIATION_NOT_CONFIRMABLE, INSUFFICIENT_CREDIT or REQUEST_IN_PROGRESS',
    })
    @ApiUnprocessableEntityResponse({
        type: ErrorResponse,
        description: 'INVOICES_NOT_ELIGIBLE or IDEMPOTENCY_KEY_REUSED',
    })
    confirmQuote(
        @CurrentUser() supplier: SupplierUser,
        @Idempotent() request: IdempotentRequest,
        @Param() { id }: NegotiationParams,
    ): Promise<ConfirmedNegotiation> {
        return this.negotiationsService.confirmQuote(supplier, request, id)
    }
}
