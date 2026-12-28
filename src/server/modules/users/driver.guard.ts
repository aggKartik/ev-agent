import { getAuth } from '@clerk/express';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { env } from '#/lib/env';
import { db } from '#/server/platform/db';
import {
  type DriverRequest,
  PUBLIC_ROUTE,
} from '#/server/platform/http/driver';
import { ApiError } from '#/server/platform/http/problem';
import {
  ClerkProfileError,
  getOrLinkUserByClerkId,
  resolveClerkPrimaryEmail,
} from '#/server/users';

export const authorizedParties =
  env.NODE_ENV === 'production'
    ? ['https://ev-agent.com']
    : ['http://localhost:3000', 'http://127.0.0.1:3000'];

export function profileFailure(error: unknown): never {
  if (error instanceof ClerkProfileError) {
    throw new ApiError(
      502,
      'CLERK_PROFILE_FAILED',
      'Could not access your profile.',
    );
  }
  throw error;
}

@Injectable()
export class DriverGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    if (Reflect.getMetadata(PUBLIC_ROUTE, context.getHandler())) return true;

    const request = context.switchToHttp().getRequest<DriverRequest>();
    if (!('auth' in request)) throw new UnauthorizedException();
    const { isAuthenticated, userId: clerkUserId } = getAuth(request, {
      acceptsToken: 'session_token',
    });
    if (!isAuthenticated || !clerkUserId) throw new UnauthorizedException();

    if (
      request.headers.cookie &&
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      !authorizedParties.includes(request.headers.origin ?? '')
    ) {
      throw new ForbiddenException();
    }

    const user = await getOrLinkUserByClerkId(db, clerkUserId, () =>
      resolveClerkPrimaryEmail(clerkUserId),
    ).catch(profileFailure);
    request.driver = { userId: user.id, clerkUserId, db };
    return true;
  }
}
