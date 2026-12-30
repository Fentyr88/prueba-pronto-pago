import { ApiProperty } from '@nestjs/swagger'
import { NegotiationSummary } from './negotiation-page.dto'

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

export class QuoteResponse extends NegotiationSummary {
    @ApiProperty({ type: 'integer', example: 900 })
    remainingSeconds!: number

    @ApiProperty({ type: [QuotedInvoice] })
    invoices!: QuotedInvoice[]
}
