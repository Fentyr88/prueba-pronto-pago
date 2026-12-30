import { ApiProperty } from '@nestjs/swagger'

export class CreditLineResponse {
    @ApiProperty({ example: 'P-001' })
    payerId!: string

    @ApiProperty({ example: '50000.00' })
    limitAmount!: string

    @ApiProperty({ example: '12500.50' })
    reservedAmount!: string

    @ApiProperty({ example: '0.00' })
    usedAmount!: string

    @ApiProperty({ example: '37499.50' })
    availableAmount!: string
}
