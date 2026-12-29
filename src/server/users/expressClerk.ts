import { clerkClient } from '@clerk/express';
import { clerkFirstName } from '#/server/users/clerkFirstName';

/**
 * Nest/Express Clerk Backend API helpers. The TanStack Start release path
 * keeps `#/server/users` on `@clerk/tanstack-react-start/server` so legacy
 * file routes and tRPC continue to resolve Clerk through `auth()`.
 */

export class ClerkProfileError extends Error {
  constructor() {
    super('Could not access your profile.');
    this.name = 'ClerkProfileError';
  }
}

async function readClerkUser(clerkUserId: string) {
  try {
    return await clerkClient.users.getUser(clerkUserId);
  } catch {
    throw new ClerkProfileError();
  }
}

/**
 * Primary email used only when `getOrLinkUserByClerkId` has no Clerk row yet.
 * Matches the Start helper: missing Clerk data returns null rather than
 * failing the request.
 */
export async function resolveExpressClerkPrimaryEmail(
  clerkUserId: string,
): Promise<string | null> {
  try {
    const user = await clerkClient.users.getUser(clerkUserId);
    const primaryId = user.primaryEmailAddressId;
    if (primaryId) {
      const match = user.emailAddresses.find((email) => email.id === primaryId);
      if (match) return match.emailAddress;
    }
    return user.emailAddresses[0]?.emailAddress ?? null;
  } catch {
    return null;
  }
}

export async function resolveExpressClerkFirstName(
  clerkUserId: string,
): Promise<string | null> {
  const user = await readClerkUser(clerkUserId);
  return clerkFirstName(user);
}

export async function setExpressClerkUserFirstName(
  clerkUserId: string,
  firstName: string,
): Promise<void> {
  try {
    await clerkClient.users.updateUser(clerkUserId, { firstName });
  } catch {
    throw new ClerkProfileError();
  }
}
