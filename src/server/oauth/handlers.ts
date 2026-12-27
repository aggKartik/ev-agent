import { auth } from '@clerk/tanstack-react-start/server';
import { env } from '#/lib/env';
import { PRIVATE_NO_STORE, withPrivateNoStore } from '#/lib/privateCache';
import { registerAllProviders } from '#/server/integrations';
import { db } from '#/server/platform/db';
import {
  getOrLinkUserByClerkId,
  resolveClerkPrimaryEmail,
} from '#/server/users';
import { beginAuthorization, completeAuthorization } from './client';
import { InvalidStateError, OAuthError, UnknownProviderError } from './errors';
import { getProviderBySlug } from './registry';
import { clearStateCookie } from './state-cookie';
import { upsertLinkedAccount } from './store';
import type { OAuthProvider } from './types';

// Ensure every OAuth provider is registered before any callback or connect
// request reaches getProviderBySlug. Routes handling OAuth go through their
// own bundles and may be evaluated before the tRPC router has populated the
// registry, so we re-run the (idempotent) registration here.
registerAllProviders();

/**
 * Derive the OAuth redirect URI for a given provider. Falls back to
 * OAUTH_BASE_URL + '/api/oauth/{slug}/callback' so adding a new provider
 * doesn't require a new env var unless the provider insists on a
 * bespoke host.
 */
function resolveRedirectUri(providerSlug: string): string {
  const base = env.OAUTH_BASE_URL?.replace(/\/$/, '');
  if (!base) {
    throw new Error(
      'OAUTH_BASE_URL is not configured; cannot derive OAuth redirect URI.',
    );
  }
  return `${base}/api/oauth/${providerSlug}/callback`;
}

function redirectToOnboarding(params: Record<string, string>): Response {
  const search = new URLSearchParams(params).toString();
  const headers = new Headers({
    Location: `/onboarding?${search}`,
    'Cache-Control': PRIVATE_NO_STORE,
  });
  headers.append('Set-Cookie', clearStateCookie());
  return new Response(null, { status: 302, headers });
}

/**
 * Resolve a provider slug to its {@link OAuthProvider}, or return a 404
 * response if no integration is registered under that slug.
 */
async function requireOAuthSession(): Promise<
  { userId: string } | { response: Response }
> {
  const { isAuthenticated, userId } = await auth();
  if (!isAuthenticated || !userId) {
    return {
      response: withPrivateNoStore(
        new Response('Unauthorized', { status: 401 }),
      ),
    };
  }
  return { userId };
}

function resolveProvider(
  providerSlug: string,
): { provider: OAuthProvider } | { response: Response } {
  try {
    return { provider: getProviderBySlug(providerSlug) };
  } catch (err) {
    if (err instanceof UnknownProviderError) {
      return {
        response: withPrivateNoStore(
          new Response(`Unknown OAuth provider "${providerSlug}".`, {
            status: 404,
          }),
        ),
      };
    }
    throw err;
  }
}

/**
 * GET /api/oauth/{provider}/connect
 *
 * Requires a Clerk session. Generates state + PKCE, writes the signed
 * cookie, and 302s to the provider's authorize URL.
 */
export async function handleOAuthConnect(
  providerSlug: string,
  _request: Request,
): Promise<Response> {
  const session = await requireOAuthSession();
  if ('response' in session) return session.response;

  const resolved = resolveProvider(providerSlug);
  if ('response' in resolved) {
    return withPrivateNoStore(resolved.response);
  }

  const { redirectUrl, setCookie } = beginAuthorization({
    provider: resolved.provider,
    clerkUserId: session.userId,
    redirectUri: resolveRedirectUri(providerSlug),
  });

  return new Response(null, {
    status: 302,
    headers: {
      Location: redirectUrl,
      'Set-Cookie': setCookie,
      'Cache-Control': PRIVATE_NO_STORE,
    },
  });
}

function callbackErrorRedirect(providerSlug: string, reason: string): Response {
  return redirectToOnboarding({
    connect: 'error',
    provider: providerSlug,
    reason,
  });
}

type CallbackParams =
  | { ok: true; code: string; state: string }
  | { ok: false; reason: string };

function parseCallbackParams(request: Request): CallbackParams {
  const url = new URL(request.url);
  const remoteError = url.searchParams.get('error');
  if (remoteError) return { ok: false, reason: remoteError };
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return { ok: false, reason: 'missing_params' };
  return { ok: true, code, state };
}

function callbackErrorReason(err: unknown): string | null {
  if (err instanceof InvalidStateError) return err.reason;
  if (err instanceof OAuthError) return err.code;
  return null;
}

async function persistOAuthCallback(args: {
  provider: OAuthProvider;
  providerSlug: string;
  clerkUserId: string;
  request: Request;
  code: string;
  state: string;
}): Promise<void> {
  const { tokens } = await completeAuthorization({
    provider: args.provider,
    clerkUserId: args.clerkUserId,
    redirectUri: resolveRedirectUri(args.providerSlug),
    request: args.request,
    code: args.code,
    state: args.state,
  });
  const user = await getOrLinkUserByClerkId(db, args.clerkUserId, () =>
    resolveClerkPrimaryEmail(args.clerkUserId),
  );
  await upsertLinkedAccount(db, args.providerSlug, user.id, tokens);
}

/**
 * GET /api/oauth/{provider}/callback
 *
 * Verifies the signed state cookie, exchanges the authorization code,
 * encrypts + persists the tokens, and redirects back to onboarding with
 * `?connected={slug}` (or `?connect=error&reason=...`).
 */
export async function handleOAuthCallback(
  providerSlug: string,
  request: Request,
): Promise<Response> {
  const session = await requireOAuthSession();
  if ('response' in session) return session.response;

  const resolved = resolveProvider(providerSlug);
  if ('response' in resolved) return withPrivateNoStore(resolved.response);

  const params = parseCallbackParams(request);
  if (!params.ok) return callbackErrorRedirect(providerSlug, params.reason);

  try {
    await persistOAuthCallback({
      provider: resolved.provider,
      providerSlug,
      clerkUserId: session.userId,
      request,
      code: params.code,
      state: params.state,
    });
  } catch (err) {
    const reason = callbackErrorReason(err);
    if (reason) return callbackErrorRedirect(providerSlug, reason);
    throw err;
  }

  return redirectToOnboarding({ connected: providerSlug });
}
