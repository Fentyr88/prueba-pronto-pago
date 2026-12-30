import { applyDecorators, SetMetadata } from '@nestjs/common'
import { ApiSecurity } from '@nestjs/swagger'

export const IS_PUBLIC_KEY = 'isPublic'

export const Public = (): ClassDecorator & MethodDecorator =>
    applyDecorators(SetMetadata(IS_PUBLIC_KEY, true), ApiSecurity({}))
