import { Body, Controller, Header, HttpCode, HttpStatus, Post } from '@nestjs/common'
import {
    ApiBadRequestResponse,
    ApiOkResponse,
    ApiOperation,
    ApiServiceUnavailableResponse,
    ApiTags,
    ApiTooManyRequestsResponse,
    ApiUnauthorizedResponse,
} from '@nestjs/swagger'
import { ErrorResponse } from '../common/errors/error-response.dto'
import { AuthService } from './auth.service'
import { LoginRequest } from './dto/login-request.dto'
import { LoginResponse } from './dto/login-response.dto'
import { Public } from './public.decorator'

const RETRY_AFTER_HEADER = { 'Retry-After': { schema: { type: 'integer' as const } } }

@ApiTags('auth')
@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService) {}

    @Post('login')
    @Public()
    @HttpCode(HttpStatus.OK)
    @Header('Cache-Control', 'no-store')
    @ApiOperation({ summary: 'Exchange an email and a password for an access token' })
    @ApiOkResponse({ type: LoginResponse })
    @ApiBadRequestResponse({ type: ErrorResponse, description: 'VALIDATION_FAILED' })
    @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'INVALID_CREDENTIALS' })
    @ApiTooManyRequestsResponse({
        type: ErrorResponse,
        description: 'TOO_MANY_REQUESTS',
        headers: RETRY_AFTER_HEADER,
    })
    @ApiServiceUnavailableResponse({
        type: ErrorResponse,
        description: 'SERVICE_UNAVAILABLE',
        headers: RETRY_AFTER_HEADER,
    })
    login(@Body() credentials: LoginRequest): Promise<LoginResponse> {
        return this.authService.login(credentials)
    }
}
