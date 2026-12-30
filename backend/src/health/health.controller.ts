import { Controller, Get } from '@nestjs/common'
import {
    ApiOkResponse,
    ApiOperation,
    ApiServiceUnavailableResponse,
    ApiTags,
} from '@nestjs/swagger'
import { SkipThrottle } from '@nestjs/throttler'
import { Public } from '../auth/public.decorator'
import { ErrorResponse } from '../common/errors/error-response.dto'
import { HealthResponse } from './dto/health-response.dto'
import { HealthService } from './health.service'

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
    constructor(private readonly healthService: HealthService) {}

    @Get()
    @ApiOperation({ summary: 'Check that the API and its database answer' })
    @ApiOkResponse({ type: HealthResponse })
    @ApiServiceUnavailableResponse({
        type: ErrorResponse,
        description: 'The database does not answer',
        headers: { 'Retry-After': { schema: { type: 'integer' } } },
    })
    async getHealth(): Promise<HealthResponse> {
        await this.healthService.checkDatabase()
        return { status: 'ok' }
    }
}
