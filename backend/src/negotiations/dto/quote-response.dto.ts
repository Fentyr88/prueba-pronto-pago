import { ApiProperty } from '@nestjs/swagger'
import { NegotiationStatus } from '@prisma/client'

export class QuotedInvoice {
    @ApiProperty({ example: 'INV-001' })
    invoiceId!: string

    @ApiProperty({ example: '10000.00' })
    amount!: string

    @ApiProperty({ type: 'integer', example: 45 })
    termDays!: number

    @ApiProperty({ example: '0.1050' })
    annualRate!: string

    @ApiProperty({ example: '131.25' })
    discount!: string

    @ApiProperty({ example: '50.00' })
    fee!: string

    @ApiProperty({ example: '9818.75' })
    net!: string
}

export class QuoteResponse {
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

    @ApiProperty({ type: 'integer', example: 900 })
    remainingSeconds!: number

    @ApiProperty({ example: '12500.50' })
    totalAmount!: string

    @ApiProperty({ example: '150.00' })
    totalDiscount!: string

    @ApiProperty({ example: '62.50' })
    totalFee!: string

    @ApiProperty({ example: '12288.00' })
    totalNet!: string

    @ApiProperty({ type: [QuotedInvoice] })
    invoices!: QuotedInvoice[]
}
