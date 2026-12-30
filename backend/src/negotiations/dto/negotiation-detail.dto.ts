import { ApiProperty } from '@nestjs/swagger'
import { NegotiationStatus } from '@prisma/client'
import { QuoteResponse } from './quote-response.dto'

export const TREASURY_EVENT_TYPES = [
    'PAYMENT_TRANSIENT_ERROR',
    'PAYMENT_REJECTED',
    'PAYMENT_RESULT_UNKNOWN',
    'LOOKUP_PAID',
    'LOOKUP_NOT_PAID',
    'LOOKUP_UNANSWERED',
] as const

export type TreasuryEventType = (typeof TREASURY_EVENT_TYPES)[number]

export class TimelineEvent {
    @ApiProperty({ enum: [...Object.values(NegotiationStatus), ...TREASURY_EVENT_TYPES] })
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
