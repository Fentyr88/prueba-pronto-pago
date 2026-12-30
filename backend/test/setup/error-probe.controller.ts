import { Body, Controller, Get, Post } from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'
import { Matches } from 'class-validator'
import { Public } from '../../src/auth/public.decorator'
import { DomainError } from '../../src/common/errors/domain-error'
import { PrismaService } from '../../src/prisma/prisma.service'

class ProbeRequest {
    @Matches(/^INV-\d{3}$/)
    invoiceId!: string
}

@Public()
@SkipThrottle()
@Controller('probe')
export class ErrorProbeController {
    constructor(private readonly prisma: PrismaService) {}

    @Post('validation')
    validate(@Body() request: ProbeRequest): ProbeRequest {
        return request
    }

    @Get('domain-error')
    throwDomainError(): never {
        throw new DomainError('VALIDATION_FAILED', [
            { invoiceId: 'INV-005', reason: 'TERM_TOO_SHORT', message: 'The term is too short.' },
        ])
    }

    @Get('unexpected')
    throwUnexpectedError(): never {
        throw new Error('internal-secret-detail')
    }

    @Get('broken-rule')
    async breakDatabaseRule(): Promise<void> {
        await this.prisma.creditLine.updateMany({ data: { limitAmount: -1 } })
    }

    @Get('duplicate')
    async createDuplicate(): Promise<void> {
        await this.prisma.payer.create({ data: { id: 'P-001', name: 'Duplicated payer' } })
    }
}
