import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common'
import {
    ApiAcceptedResponse,
    ApiBadRequestResponse,
    ApiConflictResponse,
    ApiCreatedResponse,
    ApiForbiddenResponse,
    ApiHeader,
    ApiNotFoundResponse,
    ApiOkResponse,
    ApiOperation,
    ApiTags,
    ApiUnauthorizedResponse,
    ApiUnprocessableEntityResponse,
} from '@nestjs/swagger'
import type { SupplierUser } from '../auth/authenticated-user'
import { CurrentUser } from '../auth/current-user.decorator'
import { Roles } from '../auth/roles.decorator'
import { ErrorResponse } from '../common/errors/error-response.dto'
import { PageQuery } from '../common/http/page-query.dto'
import type { IdempotentRequest } from '../common/idempotency/idempotent.decorator'
import { Idempotent } from '../common/idempotency/idempotent.decorator'
import { CreateQuoteRequest } from './dto/create-quote.dto'
import { NegotiationDetail } from './dto/negotiation-detail.dto'
import { NegotiationPage } from './dto/negotiation-page.dto'
import { NegotiationParams } from './dto/negotiation-params.dto'
import { NegotiationStatusResponse } from './dto/negotiation-status.dto'
import { QuoteResponse } from './dto/quote-response.dto'
import { NegotiationQueriesService } from './negotiation-queries.service'
import { NegotiationsService } from './negotiations.service'

@ApiTags('negotiations')
@Controller('negotiations')
export class NegotiationsController {
    constructor(
        private readonly negotiationsService: NegotiationsService,
        private readonly negotiationQueriesService: NegotiationQueriesService,
    ) {}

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
    @ApiAcceptedResponse({ type: NegotiationStatusResponse })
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
    ): Promise<NegotiationStatusResponse> {
        return this.negotiationsService.confirmQuote(supplier, request, id)
    }

    @Post(':id/cancel')
    @Roles('SUPPLIER')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Cancel a confirmed negotiation and release what it reserved' })
    @ApiHeader({ name: 'Idempotency-Key', required: true, schema: { format: 'uuid' } })
    @ApiOkResponse({ type: NegotiationStatusResponse })
    @ApiBadRequestResponse({
        type: ErrorResponse,
        description: 'VALIDATION_FAILED or IDEMPOTENCY_KEY_REQUIRED',
    })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN' })
    @ApiNotFoundResponse({ type: ErrorResponse, description: 'NEGOTIATION_NOT_FOUND' })
    @ApiConflictResponse({
        type: ErrorResponse,
        description: 'NEGOTIATION_NOT_CANCELLABLE or REQUEST_IN_PROGRESS',
    })
    @ApiUnprocessableEntityResponse({ type: ErrorResponse, description: 'IDEMPOTENCY_KEY_REUSED' })
    cancelNegotiation(
        @CurrentUser() supplier: SupplierUser,
        @Idempotent() request: IdempotentRequest,
        @Param() { id }: NegotiationParams,
    ): Promise<NegotiationStatusResponse> {
        return this.negotiationsService.cancelNegotiation(supplier, request, id)
    }

    @Get()
    @Roles('SUPPLIER')
    @ApiOperation({ summary: 'List the negotiations of the supplier, newest first' })
    @ApiOkResponse({ type: NegotiationPage })
    @ApiBadRequestResponse({ type: ErrorResponse, description: 'VALIDATION_FAILED' })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN' })
    listNegotiations(
        @CurrentUser() { supplierId }: SupplierUser,
        @Query() query: PageQuery,
    ): Promise<NegotiationPage> {
        return this.negotiationQueriesService.listNegotiations(supplierId, query)
    }

    @Get(':id')
    @Roles('SUPPLIER')
    @ApiOperation({ summary: 'Get a negotiation with its invoices and timeline' })
    @ApiOkResponse({ type: NegotiationDetail })
    @ApiBadRequestResponse({ type: ErrorResponse, description: 'VALIDATION_FAILED' })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN' })
    @ApiNotFoundResponse({ type: ErrorResponse, description: 'NEGOTIATION_NOT_FOUND' })
    getNegotiation(
        @CurrentUser() { supplierId }: SupplierUser,
        @Param() { id }: NegotiationParams,
    ): Promise<NegotiationDetail> {
        return this.negotiationQueriesService.getNegotiation(supplierId, id)
    }
}
