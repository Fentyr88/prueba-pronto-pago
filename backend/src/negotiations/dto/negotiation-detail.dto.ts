import { ApiProperty } from '@nestjs/swagger'
import { NegotiationStatus } from '@prisma/client'
import { QuoteResponse } from './quote-response.dto'

export class TimelineEvent {
    @ApiProperty({ example: 'CONFIRMED' })
    type!: string

    @ApiProperty({ type: String, enum: Object.values(NegotiationStatus), nullable: true })
    fromStatus!: NegotiationStatus | null

    @ApiProperty({ type: String, enum: Object.values(NegotiationStatus), nullable: true })
    toStatus!: NegotiationStatus | null

    @ApiProperty({ description: 'Id of the user, or SYSTEM' })
    actor!: string

    @ApiProperty()
    correlationId!: string

    @ApiProperty({ format: 'date-time' })
    occurredAt!: string
}

export class NegotiationDetail extends QuoteResponse {
    @ApiProperty({ type: String, format: 'uuid', nullable: true })
    treasuryPaymentId!: string | null

    @ApiProperty({ type: [TimelineEvent] })
    events!: TimelineEvent[]
}
