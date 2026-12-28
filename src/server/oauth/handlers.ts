// Legacy Start entry points. The Nest controller calls authorization directly.
import { auth } from '@clerk/tanstack-react-start/server';
import { withPrivateNoStore } from '#/lib/privateCache';
import { registerAllProviders } from '#/server/integrations';
import { db } from '#/server/platform/db';
import {
  getOrLinkUserByClerkId,
  resolveClerkPrimaryEmail,
} from '#/server/users';
import { callback, connect } from './authorization';
import { tryGetProviderBySlug } from './registry';

registerAllProviders();

async function sessionFor(slug: string) {
  const { isAuthenticated, userId } = await auth();
  if (!isAuthenticated || !userId) {
    return withPrivateNoStore(new Response('Unauthorized', { status: 401 }));
  }
  const provider = tryGetProviderBySlug(slug);
  if (!provider) {
    return withPrivateNoStore(
      new Response('Unknown OAuth provider.', { status: 404 }),
    );
  }
  return { provider, clerkUserId: userId };
}

export async function handleOAuthConnect(slug: string, _request: Request) {
  const session = await sessionFor(slug);
  if (session instanceof Response) return session;
  return connect(session.provider, session.clerkUserId);
}

export async function handleOAuthCallback(slug: string, request: Request) {
  const session = await sessionFor(slug);
  if (session instanceof Response) return session;
  const { provider, clerkUserId } = session;
  const user = await getOrLinkUserByClerkId(db, clerkUserId, () =>
    resolveClerkPrimaryEmail(clerkUserId),
  );
  return callback(provider, request, { db, clerkUserId, userId: user.id });
}
