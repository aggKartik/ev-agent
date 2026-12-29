import { OAuthError } from '#/server/modules/oauth/errors';
import type {
  BuildAuthorizeUrlArgs,
  ExchangeCodeArgs,
  OAuthProvider,
  RefreshTokensArgs,
  TokenSet,
} from '#/server/modules/oauth/types';
import {
  readTeslaConfig,
  TESLA_AUTHORIZE_URL,
  TESLA_TOKEN_URL,
  teslaAudience,
  teslaOAuthScopes,
} from '../tesla.config';
import { invalidate } from '../tesla-fleet.cache';

/**
 * Tesla Fleet API OAuth provider.
 *
 * Reference: https://developer.tesla.com/docs/fleet-api/authentication/third-party-tokens
 *
 * Tesla's surface is split across two hosts: authorize on auth.tesla.com and
 * the token endpoint on fleet-auth.prd.vn.cloud.tesla.com. The `audience`
 * parameter selects the regional Fleet API base URL and is required on every
 * token exchange and refresh.
 */

type RawTokenResponse = {
  access_token?: unknown;
  refresh_token?: unknown;
  id_token?: unknown;
  scope?: unknown;
  token_type?: unknown;
  expires_in?: unknown;
  error?: unknown;
  error_description?: unknown;
};

function requireConfig() {
  const config = readTeslaConfig();
  if (!config) {
    throw new OAuthError(
      'missing_config',
      'TESLA_CLIENT_ID / TESLA_CLIENT_SECRET are not configured.',
    );
  }
  return config;
}

function acceptsScope(scope: string, allowed = teslaOAuthScopes()): boolean {
  return scope
    .trim()
    .split(/\s+/)
    .every((value) => allowed.includes(value));
}

function resolveGrantedScope(
  raw: unknown,
  requested: readonly string[],
): string {
  // Missing scope is never evidence of a new vehicle command grant.
  if (raw === undefined) {
    return requested.filter((value) => value !== 'vehicle_cmds').join(' ');
  }
  if (typeof raw !== 'string' || !acceptsScope(raw, requested)) {
    throw new OAuthError(
      'unexpected_scope',
      'Review EV Agent permissions in Tesla and reconnect your account.',
    );
  }
  return raw.trim();
}

/**
 * Validate Tesla's token response and project it into our {@link TokenSet}.
 *
 * Tesla's token endpoint is standard OAuth2 but a few fields are optional or
 * only present conditionally:
 *   - `token_type` is always "Bearer" in practice but we default defensively.
 *   - `refresh_token` is only returned when `offline_access` was requested,
 *     which we always do — so it remains a hard requirement.
 */
function parseTokenResponse(
  raw: RawTokenResponse,
  requested: readonly string[],
): TokenSet {
  if (typeof raw.error === 'string') {
    const detail =
      typeof raw.error_description === 'string' ? raw.error_description : '';
    throw new OAuthError(raw.error, detail);
  }

  if (
    typeof raw.access_token !== 'string' ||
    typeof raw.refresh_token !== 'string' ||
    typeof raw.expires_in !== 'number'
  ) {
    console.error('[tesla] invalid token response shape', {
      keys: Object.keys(raw),
      accessTokenType: typeof raw.access_token,
      refreshTokenType: typeof raw.refresh_token,
      expiresInType: typeof raw.expires_in,
    });
    throw new OAuthError(
      'invalid_token_response',
      'Tesla token endpoint returned an unexpected payload shape.',
    );
  }

  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    tokenType: typeof raw.token_type === 'string' ? raw.token_type : 'Bearer',
    scope: resolveGrantedScope(raw.scope, requested),
    expiresAt: new Date(Date.now() + raw.expires_in * 1000),
    remoteAccountId: null,
  };
}

async function postToTokenEndpoint(
  body: URLSearchParams,
  requested: readonly string[],
): Promise<TokenSet> {
  body.set('scope', requested.join(' '));
  const response = await fetch(TESLA_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
  });

  const text = await response.text();
  let json: RawTokenResponse;
  try {
    json = JSON.parse(text) as RawTokenResponse;
  } catch {
    throw new OAuthError(
      'invalid_token_response',
      `Tesla token endpoint returned non-JSON body (status ${response.status}).`,
    );
  }

  if (!response.ok) {
    const code =
      typeof json.error === 'string' ? json.error : `http_${response.status}`;
    const detail =
      typeof json.error_description === 'string'
        ? json.error_description
        : `Tesla token endpoint responded ${response.status}.`;
    throw new OAuthError(code, detail);
  }

  return parseTokenResponse(json, requested);
}

function buildAuthorizeUrl(args: BuildAuthorizeUrlArgs): string {
  const config = requireConfig();
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: args.redirectUri,
    scope: teslaOAuthScopes().join(' '),
    state: args.state,
    code_challenge: args.codeChallenge,
    code_challenge_method: 'S256',
  });
  return `${TESLA_AUTHORIZE_URL}?${params.toString()}`;
}

async function exchangeCode(args: ExchangeCodeArgs): Promise<TokenSet> {
  const config = requireConfig();
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code: args.code,
    code_verifier: args.codeVerifier,
    audience: teslaAudience(config.region),
    redirect_uri: args.redirectUri,
  });
  return postToTokenEndpoint(body, teslaOAuthScopes());
}

/**
 * Tesla is a confidential client (server holds `client_secret`), so per
 * RFC 6749 §6 the refresh request must authenticate the client — we always
 * send `client_secret` alongside the refresh token.
 */
async function refreshTokens(args: RefreshTokensArgs): Promise<TokenSet> {
  const config = requireConfig();
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: args.refreshToken,
    audience: teslaAudience(config.region),
  });
  const granted = new Set(args.previousScope.split(/\s+/));
  return postToTokenEndpoint(
    body,
    teslaOAuthScopes().filter((scope) => granted.has(scope)),
  );
}

export const teslaProvider: OAuthProvider = {
  slug: 'tesla',
  label: 'Tesla',
  description:
    'Live battery %, odometer, and charge state via Tesla Fleet API.',
  acceptsScope,
  buildAuthorizeUrl,
  exchangeCode,
  refreshTokens,
  onDisconnect(userId: number) {
    invalidate(userId);
  },
};
