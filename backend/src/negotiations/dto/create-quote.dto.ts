import { ApiProperty } from '@nestjs/swagger'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, Matches } from 'class-validator'

const INVOICE_ID_PATTERN = /^INV-\d{3,10}$/
const MAX_INVOICES = 50

export class CreateQuoteRequest {
    @ApiProperty({
        type: [String],
        minItems: 1,
        maxItems: MAX_INVOICES,
        uniqueItems: true,
        example: ['INV-001', 'INV-002'],
    })
    @ArrayMinSize(1)
    @ArrayMaxSize(MAX_INVOICES)
    @ArrayUnique()
    @Matches(INVOICE_ID_PATTERN, { each: true })
    invoiceIds!: string[]
}
