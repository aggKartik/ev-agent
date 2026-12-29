import { ApiError } from '#/server/common/errors/problem';
import { ClerkProfileError } from './expressClerk';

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
