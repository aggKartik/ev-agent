import type { Driver } from '#/server/common/http/driver';
import { PRIVATE_NO_STORE } from '#/server/common/http/privateCache';
import { beginAuthorization, completeAuthorization } from './client';
import {
  callbackErrorReason,
  callbackErrorRedirect,
  parseCallbackParams,
  redirectToOnboarding,
} from './onboardingRedirect';
import { resolveOAuthRedirectUri } from './redirectUri';
import { upsertLinkedAccount } from './store';
import type { OAuthProvider } from './types';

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
