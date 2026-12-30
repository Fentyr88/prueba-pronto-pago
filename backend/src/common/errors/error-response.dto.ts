import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger'
import type { ErrorCode } from './error-catalog'
import { ERROR_CATALOG } from './error-catalog'

export class FieldErrorDetail {
    @ApiProperty()
    field!: string

    @ApiProperty({ type: [String] })
    messages!: string[]
}

export class InvoiceErrorDetail {
    @ApiProperty()
    invoiceId!: string

    @ApiProperty()
    reason!: string

    @ApiProperty()
    message!: string
}

@ApiExtraModels(FieldErrorDetail, InvoiceErrorDetail)
export class ErrorResponse {
    @ApiProperty()
    statusCode!: number

    @ApiProperty({ enum: Object.keys(ERROR_CATALOG) })
    code!: ErrorCode

    @ApiProperty()
    message!: string

    @ApiProperty({
        type: 'array',
        items: {
            oneOf: [
                { $ref: getSchemaPath(FieldErrorDetail) },
                { $ref: getSchemaPath(InvoiceErrorDetail) },
            ],
        },
    })
    details!: readonly (FieldErrorDetail | InvoiceErrorDetail)[]

    @ApiProperty()
    correlationId!: string

    @ApiProperty({ format: 'date-time' })
    timestamp!: string

    @ApiProperty()
    path!: string
}
