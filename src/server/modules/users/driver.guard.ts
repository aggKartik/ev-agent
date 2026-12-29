import { getAuth } from '@clerk/express';
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { db } from '#/server/platform/db';
import {
  type DriverRequest,
  PUBLIC_ROUTE,
} from '#/server/platform/http/driver';
import { ApiError } from '#/server/platform/http/problem';
import { getOrLinkUserByClerkId } from '#/server/users';
import { resolveExpressClerkPrimaryEmail } from '#/server/users/expressClerk';
import { authorizedParties } from './authorizedParties';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isPublic(context: ExecutionContext) {
  return (
    Reflect.getMetadata(PUBLIC_ROUTE, context.getHandler()) === true ||
    Reflect.getMetadata(PUBLIC_ROUTE, context.getClass()) === true
  );
}

/**
 * Clerk Express authenticates a `Bearer` session token from Authorization
 * before it looks at cookies, and it does not fall back to a cookie when that
 * header is present. Match that credential source so an incidental cookie
 * cannot force an Origin check on a bearer write. A non-Bearer Authorization
 * header is ignored by Clerk, so cookie writes still require a trusted Origin.
 */
function clerkUsesBearerCredential(
  authorization: DriverRequest['headers']['authorization'],
) {
  const header = Array.isArray(authorization)
    ? authorization[0]
    : authorization;
  if (!header) return false;
  const [scheme, token] = header.split(' ', 2);
  return scheme === 'Bearer' && Boolean(token);
}

@Injectable()
export class DriverGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    if (isPublic(context)) return true;

    const request = context.switchToHttp().getRequest<DriverRequest>();
    if (!('auth' in request)) throw new UnauthorizedException();

    const { isAuthenticated, userId: clerkUserId } = getAuth(request, {
      acceptsToken: 'session_token',
    });
    if (!isAuthenticated || !clerkUserId) throw new UnauthorizedException();

    if (
      request.headers.cookie &&
      !clerkUsesBearerCredential(request.headers.authorization) &&
      !SAFE_METHODS.has(request.method) &&
      !authorizedParties.includes(request.headers.origin ?? '')
    ) {
      throw new ApiError(
        403,
        'ORIGIN_REJECTED',
        'Cookie-authenticated writes require a trusted Origin.',
      );
    }

    const user = await getOrLinkUserByClerkId(db, clerkUserId, () =>
      resolveExpressClerkPrimaryEmail(clerkUserId),
    );
    request.driver = { userId: user.id, clerkUserId, db };
    return true;
  }
}
