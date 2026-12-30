import { ExecutionContext, Injectable } from '@nestjs/common'
import { ThrottlerGuard, ThrottlerModuleOptions } from '@nestjs/throttler'
import { EnvironmentVariables } from '../config/environment-variables'
import { AuthenticatedRequest } from './authenticated-user'

type RequestKind = 'login' | 'read' | 'write'

const ONE_MINUTE_MILLISECONDS = 60_000
const READ_METHODS = ['GET', 'HEAD']

const getRequestKind = (context: ExecutionContext): RequestKind => {
    const { user, method } = context.switchToHttp().getRequest<AuthenticatedRequest>()
    if (!user) {
        return 'login'
    }
    return READ_METHODS.includes(method) ? 'read' : 'write'
}

export const createRateLimitOptions = (
    environment: EnvironmentVariables,
): ThrottlerModuleOptions => {
    const limits: Record<RequestKind, number> = {
        login: environment.RATE_LIMIT_LOGIN_PER_MINUTE,
        read: environment.RATE_LIMIT_READS_PER_MINUTE,
        write: environment.RATE_LIMIT_WRITES_PER_MINUTE,
    }
    return [{ ttl: ONE_MINUTE_MILLISECONDS, limit: context => limits[getRequestKind(context)] }]
}

@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
    protected override getTracker(request: AuthenticatedRequest): Promise<string> {
        return request.user ? Promise.resolve(request.user.id) : super.getTracker(request)
    }

    protected override generateKey(context: ExecutionContext, tracker: string): string {
        return `${getRequestKind(context)}:${tracker}`
    }
}
