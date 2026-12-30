import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common'
import {
    ApiAcceptedResponse,
    ApiBadRequestResponse,
    ApiBody,
    ApiConflictResponse,
    ApiCreatedResponse,
    ApiForbiddenResponse,
    ApiHeader,
    ApiNotFoundResponse,
    ApiOkResponse,
    ApiOperation,
    ApiServiceUnavailableResponse,
    ApiTags,
    ApiUnauthorizedResponse,
    ApiUnprocessableEntityResponse,
} from '@nestjs/swagger'
import type { AuthenticatedUser, SupplierUser } from '../auth/authenticated-user'
import { CurrentUser } from '../auth/current-user.decorator'
import { Roles } from '../auth/roles.decorator'
import { ErrorResponse } from '../common/errors/error-response.dto'
import type { IdempotentRequest } from '../common/idempotency/idempotent.decorator'
import { Idempotent } from '../common/idempotency/idempotent.decorator'
import { CreateQuoteRequest } from './dto/create-quote.dto'
import { EmptyRequest } from './dto/empty-request.dto'
import { NegotiationDetail } from './dto/negotiation-detail.dto'
import { NegotiationPage, NegotiationPageQuery } from './dto/negotiation-page.dto'
import { NegotiationParams } from './dto/negotiation-params.dto'
import { NegotiationStatusResponse } from './dto/negotiation-status.dto'
import { QuoteResponse } from './dto/quote-response.dto'
import { NegotiationOperatorService } from './negotiation-operator.service'
import { NegotiationQueriesService } from './negotiation-queries.service'
import { NegotiationsService } from './negotiations.service'

@ApiTags('negotiations')
@Controller('negotiations')
export class NegotiationsController {
    constructor(
        private readonly negotiationsService: NegotiationsService,
        private readonly negotiationQueriesService: NegotiationQueriesService,
        private readonly negotiationOperatorService: NegotiationOperatorService,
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
    @ApiBody({ type: EmptyRequest, required: false })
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
        @Body() _body: EmptyRequest,
        @Param() { id }: NegotiationParams,
    ): Promise<NegotiationStatusResponse> {
        return this.negotiationsService.confirmQuote(supplier, request, id)
    }

    @Post(':id/cancel')
    @Roles('SUPPLIER')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Cancel a confirmed negotiation and release what it reserved' })
    @ApiHeader({ name: 'Idempotency-Key', required: true, schema: { format: 'uuid' } })
    @ApiBody({ type: EmptyRequest, required: false })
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
        @Body() _body: EmptyRequest,
        @Param() { id }: NegotiationParams,
    ): Promise<NegotiationStatusResponse> {
        return this.negotiationsService.cancelNegotiation(supplier, request, id)
    }

    @Post(':id/retry')
    @Roles('OPERATOR')
    @HttpCode(HttpStatus.ACCEPTED)
    @ApiOperation({ summary: 'Retry a failed disbursement in a new cycle of attempts' })
    @ApiHeader({ name: 'Idempotency-Key', required: true, schema: { format: 'uuid' } })
    @ApiBody({ type: EmptyRequest, required: false })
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
        description: 'NEGOTIATION_NOT_RETRYABLE or REQUEST_IN_PROGRESS',
    })
    @ApiUnprocessableEntityResponse({ type: ErrorResponse, description: 'IDEMPOTENCY_KEY_REUSED' })
    retryDisbursement(
        @CurrentUser() operator: AuthenticatedUser,
        @Idempotent() request: IdempotentRequest,
        @Body() _body: EmptyRequest,
        @Param() { id }: NegotiationParams,
    ): Promise<NegotiationStatusResponse> {
        return this.negotiationOperatorService.retryDisbursement(operator.id, request, id)
    }

    @Post(':id/close')
    @Roles('OPERATOR')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Close a failed disbursement that treasury confirms as not paid' })
    @ApiHeader({ name: 'Idempotency-Key', required: true, schema: { format: 'uuid' } })
    @ApiBody({ type: EmptyRequest, required: false })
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
        description: 'NEGOTIATION_NOT_CLOSABLE, PAYMENT_ALREADY_EXECUTED or REQUEST_IN_PROGRESS',
    })
    @ApiUnprocessableEntityResponse({ type: ErrorResponse, description: 'IDEMPOTENCY_KEY_REUSED' })
    @ApiServiceUnavailableResponse({ type: ErrorResponse, description: 'TREASURY_STATUS_UNKNOWN' })
    closeNegotiation(
        @CurrentUser() operator: AuthenticatedUser,
        @Idempotent() request: IdempotentRequest,
        @Body() _body: EmptyRequest,
        @Param() { id }: NegotiationParams,
    ): Promise<NegotiationStatusResponse> {
        return this.negotiationOperatorService.closeNegotiation(operator.id, request, id)
    }

    @Get()
    @Roles('SUPPLIER', 'OPERATOR')
    @ApiOperation({
        summary: 'List the own negotiations, or all of them for an operator, newest first',
    })
    @ApiOkResponse({ type: NegotiationPage })
    @ApiBadRequestResponse({ type: ErrorResponse, description: 'VALIDATION_FAILED' })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN' })
    listNegotiations(
        @CurrentUser() user: AuthenticatedUser,
        @Query() query: NegotiationPageQuery,
    ): Promise<NegotiationPage> {
        return this.negotiationQueriesService.listNegotiations(user, query)
    }

    @Get(':id')
    @Roles('SUPPLIER', 'OPERATOR')
    @ApiOperation({ summary: 'Get a negotiation with its invoices and timeline' })
    @ApiOkResponse({ type: NegotiationDetail })
    @ApiBadRequestResponse({ type: ErrorResponse, description: 'VALIDATION_FAILED' })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' })
    @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN' })
    @ApiNotFoundResponse({ type: ErrorResponse, description: 'NEGOTIATION_NOT_FOUND' })
    getNegotiation(
        @CurrentUser() user: AuthenticatedUser,
        @Param() { id }: NegotiationParams,
    ): Promise<NegotiationDetail> {
        return this.negotiationQueriesService.getNegotiation(user, id)
    }
}
