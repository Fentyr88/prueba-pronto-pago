import { ApiProperty } from '@nestjs/swagger'
import { InvoiceStatus } from '@prisma/client'
import type { IneligibilityReason } from '../invoice-eligibility'
import { INELIGIBILITY_REASONS } from '../invoice-eligibility'

export class InvoiceSummary {
    @ApiProperty({ example: 'INV-001' })
    id!: string

    @ApiProperty({ example: 'P-001' })
    payerId!: string

    @ApiProperty({ example: '10000.00' })
    amount!: string

    @ApiProperty({ format: 'date', example: '2026-04-16' })
    dueDate!: string

    @ApiProperty({ enum: Object.values(InvoiceStatus) })
    status!: InvoiceStatus

    @ApiProperty()
    isEligible!: boolean

    @ApiProperty({ type: String, enum: INELIGIBILITY_REASONS, nullable: true })
    ineligibilityReason!: IneligibilityReason | null
}

export class InvoicePage {
    @ApiProperty({ type: [InvoiceSummary] })
    items!: InvoiceSummary[]

    @ApiProperty({ type: 'integer' })
    page!: number

    @ApiProperty({ type: 'integer' })
    pageSize!: number

    @ApiProperty({ type: 'integer' })
    total!: number
}
