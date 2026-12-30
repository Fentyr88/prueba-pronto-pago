import { createParamDecorator, ExecutionContext } from '@nestjs/common'
import { AuthenticatedRequest } from './authenticated-user'

export const CurrentUser = createParamDecorator(
    (_options: unknown, context: ExecutionContext) =>
        context.switchToHttp().getRequest<AuthenticatedRequest>().user,
)
