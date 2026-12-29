import { PRIVATE_NO_STORE } from '#/lib/privateCache';
import type { Driver } from '#/server/platform/http/driver';
import { beginAuthorization, completeAuthorization } from './client';
import { InvalidStateError, OAuthError } from './errors';
import { resolveOAuthRedirectUri } from './redirectUri';
import { clearStateCookie } from './state-cookie';
import { upsertLinkedAccount } from './store';
import type { OAuthProvider } from './types';

function redirectToOnboarding(params: Record<string, string>): Response {
  const search = new URLSearchParams(params).toString();
  const headers = new Headers({
    Location: `/onboarding?${search}`,
    'Cache-Control': PRIVATE_NO_STORE,
  });
  headers.append('Set-Cookie', clearStateCookie());
  return new Response(null, { status: 302, headers });
}

/** Start OAuth: signed state, PKCE, and the state cookie. */
export function connectAuthorization(
  provider: OAuthProvider,
  clerkUserId: string,
): Response {
  const { redirectUrl, setCookie } = beginAuthorization({
    provider,
    clerkUserId,
    redirectUri: resolveOAuthRedirectUri(provider.slug),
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

/**
 * Finish the provider callback for an already-resolved internal driver.
 * Ownership uses `driver.userId`; the Clerk id only binds the signed state.
 */
export async function completeAuthorizationCallback(
  provider: OAuthProvider,
  request: Request,
  driver: Driver,
): Promise<Response> {
  const params = parseCallbackParams(request);
  if (!params.ok) return callbackErrorRedirect(provider.slug, params.reason);

  try {
    const { tokens } = await completeAuthorization({
      provider,
      clerkUserId: driver.clerkUserId,
      redirectUri: resolveOAuthRedirectUri(provider.slug),
      request,
      code: params.code,
      state: params.state,
    });
    await upsertLinkedAccount(driver.db, provider.slug, driver.userId, tokens);
  } catch (err) {
    const reason = callbackErrorReason(err);
    if (reason) return callbackErrorRedirect(provider.slug, reason);
    throw err;
  }

  return redirectToOnboarding({ connected: provider.slug });
}
