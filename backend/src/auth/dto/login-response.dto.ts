import { ApiProperty } from '@nestjs/swagger'
import { UserRole } from '@prisma/client'

export class LoginUser {
    @ApiProperty({ example: 'proveedor1@demo.test' })
    email!: string

    @ApiProperty({ enum: Object.values(UserRole) })
    role!: UserRole

    @ApiProperty({ type: String, nullable: true, example: 'S-001' })
    supplierId!: string | null
}

export class LoginResponse {
    @ApiProperty({ description: 'JWT for the Authorization header' })
    accessToken!: string

    @ApiProperty({ example: 1800 })
    expiresInSeconds!: number

    @ApiProperty()
    user!: LoginUser
}
