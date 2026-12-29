import { env } from '#/server/common/config/env';
import { OAuthError } from '../errors';

/**
 * Derive the OAuth redirect URI from configured `OAUTH_BASE_URL`. Never
 * from the inbound Host header.
 */
export function resolveOAuthRedirectUri(providerSlug: string): string {
  const base = env.OAUTH_BASE_URL?.replace(/\/$/, '');
  if (!base) {
    throw new OAuthError(
      'missing_config',
      'OAUTH_BASE_URL is not configured; cannot derive OAuth redirect URI.',
    );
  }
  return `${base}/api/oauth/${providerSlug}/callback`;
}
