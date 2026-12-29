import type { QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { emptyOnboardingSearch } from '#/client/features/onboarding/helpers/search';
import { getMe, type Profile } from '#/client/lib/api';
import { HttpError } from '#/client/lib/http';
import { queryKeys } from '#/client/lib/queryKeys';
import { type ClerkSessionSnapshot, waitForClerkReady } from './clerkSession';

export function isForceOnboarding(force: unknown): boolean {
  return force === '1' || force === 1 || force === true || force === 'true';
}

export type MeLookup =
  | { ok: true; profile: Profile }
  | { ok: false; unauthorized: boolean };

export async function loadCachedMe(
  queryClient: QueryClient,
  userId: string,
): Promise<MeLookup> {
  try {
    const profile = await queryClient.fetchQuery({
      queryKey: queryKeys.me(userId),
      queryFn: ({ signal }) => getMe(signal),
      staleTime: 5 * 60_000,
    });
    return { ok: true, profile };
  } catch (error) {
    const unauthorized = error instanceof HttpError && error.status === 401;
    return { ok: false, unauthorized };
  }
}

export function resolveSignedInGate(session: ClerkSessionSnapshot) {
  if (!session.isSignedIn || !session.userId) {
    throw redirect({ to: '/sign-in' });
  }
  return session.userId;
}

export function resolveOnboardedGate(args: {
  lookup: MeLookup;
  destination: 'dashboard' | 'plan';
}) {
  if (!args.lookup.ok) {
    if (args.lookup.unauthorized) throw redirect({ to: '/sign-in' });
    return;
  }
  if (!args.lookup.profile.onboarded) {
    throw redirect({ to: '/onboarding', search: emptyOnboardingSearch });
  }
}

export function resolveOnboardingGate(args: {
  lookup: MeLookup;
  force: unknown;
}) {
  if (!args.lookup.ok) {
    if (args.lookup.unauthorized) throw redirect({ to: '/sign-in' });
    return;
  }
  if (args.lookup.profile.onboarded && !isForceOnboarding(args.force)) {
    throw redirect({ to: '/dashboard' });
  }
}

async function requireSignedIn() {
  const session = await waitForClerkReady();
  return resolveSignedInGate(session);
}

export async function requireOnboarded(
  queryClient: QueryClient,
  destination: 'dashboard' | 'plan',
) {
  const userId = await requireSignedIn();
  const lookup = await loadCachedMe(queryClient, userId);
  resolveOnboardedGate({ lookup, destination });
  return { userId, lookup };
}

export async function requireOnboardingAccess(
  queryClient: QueryClient,
  force: unknown,
) {
  const userId = await requireSignedIn();
  const lookup = await loadCachedMe(queryClient, userId);
  resolveOnboardingGate({ lookup, force });
  return { userId, lookup };
}
