import { ApiProperty } from '@nestjs/swagger'
import { NegotiationStatus } from '@prisma/client'

export class NegotiationStatusResponse {
    @ApiProperty({ format: 'uuid' })
    id!: string

    @ApiProperty({ enum: Object.values(NegotiationStatus), example: NegotiationStatus.CONFIRMED })
    status!: NegotiationStatus
}
