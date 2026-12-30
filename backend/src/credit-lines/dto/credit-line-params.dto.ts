import { ApiProperty } from '@nestjs/swagger'
import { Matches } from 'class-validator'

const PAYER_ID_PATTERN = /^P-\d{3,10}$/

export class CreditLineParams {
    @ApiProperty({ example: 'P-001', pattern: PAYER_ID_PATTERN.source })
    @Matches(PAYER_ID_PATTERN, { message: 'payerId must look like P-001' })
    payerId!: string
}
