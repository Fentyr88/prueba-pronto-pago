import { ApiProperty } from '@nestjs/swagger'
import { NegotiationStatus } from '@prisma/client'

export class NegotiationSummary {
    @ApiProperty({ format: 'uuid' })
    id!: string

    @ApiProperty({ enum: Object.values(NegotiationStatus), example: NegotiationStatus.QUOTED })
    status!: NegotiationStatus

    @ApiProperty({ example: 'P-001' })
    payerId!: string

    @ApiProperty({ format: 'date', example: '2026-03-02' })
    valueDate!: string

    @ApiProperty({ format: 'date-time' })
    quotedAt!: string

    @ApiProperty({ format: 'date-time' })
    expiresAt!: string

    @ApiProperty({ example: '12500.50' })
    totalAmount!: string

    @ApiProperty({ example: '150.00' })
    totalDiscount!: string

    @ApiProperty({ example: '62.50' })
    totalFee!: string

    @ApiProperty({ example: '12288.00' })
    totalNet!: string
}

export class NegotiationPage {
    @ApiProperty({ type: [NegotiationSummary] })
    items!: NegotiationSummary[]

    @ApiProperty({ type: 'integer' })
    page!: number

    @ApiProperty({ type: 'integer' })
    pageSize!: number

    @ApiProperty({ type: 'integer' })
    total!: number
}
