import { PRIVATE_NO_STORE } from '#/server/common/http/privateCache';
import { InvalidStateError, OAuthError } from '../errors';
import { clearStateCookie } from './state-cookie';

export function redirectToOnboarding(params: Record<string, string>): Response {
  const search = new URLSearchParams(params).toString();
  const headers = new Headers({
    Location: `/onboarding?${search}`,
    'Cache-Control': PRIVATE_NO_STORE,
  });
  headers.append('Set-Cookie', clearStateCookie());
  return new Response(null, { status: 302, headers });
}

export function callbackErrorRedirect(
  providerSlug: string,
  reason: string,
): Response {
  return redirectToOnboarding({
    connect: 'error',
    provider: providerSlug,
    reason,
  });
}

export type CallbackParams =
  | { ok: true; code: string; state: string }
  | { ok: false; reason: string };

export function parseCallbackParams(request: Request): CallbackParams {
  const url = new URL(request.url);
  const remoteError = url.searchParams.get('error');
  if (remoteError) return { ok: false, reason: remoteError };
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return { ok: false, reason: 'missing_params' };
  return { ok: true, code, state };
}

export function callbackErrorReason(err: unknown): string | null {
  if (err instanceof InvalidStateError) return err.reason;
  if (err instanceof OAuthError) return err.code;
  return null;
}
