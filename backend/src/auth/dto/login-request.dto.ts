import { ApiProperty } from '@nestjs/swagger'
import { Matches } from 'class-validator'
import { EMAIL_PATTERN, EMAIL_RULE, PASSWORD_PATTERN, PASSWORD_RULE } from '../credential-patterns'

export class LoginRequest {
    @ApiProperty({ format: 'email', maxLength: 254, example: 'proveedor1@demo.test' })
    @Matches(EMAIL_PATTERN, { message: `email ${EMAIL_RULE}` })
    email!: string

    @ApiProperty({ format: 'password', minLength: 1, maxLength: 128, writeOnly: true })
    @Matches(PASSWORD_PATTERN, { message: `password ${PASSWORD_RULE}` })
    password!: string
}
