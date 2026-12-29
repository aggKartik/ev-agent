import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '#/server/common/config/env';
import { teslaProvider } from '#/server/modules/tesla/clients/tesla-oauth.client';

vi.mock('#/server/common/config/env', () => ({
  env: {
    TESLA_CLIENT_ID: 'client',
    TESLA_CLIENT_SECRET: 'secret',
    TESLA_REGION: 'na',
  },
}));

const readOnly = 'openid offline_access vehicle_device_data';
const withCommands = `${readOnly} vehicle_cmds`;
const redirectUri = 'https://example.test/api/oauth/tesla/callback';

function mockTokens(scope?: string) {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      access_token: 'access',
      refresh_token: 'rotated',
      expires_in: 3600,
      scope,
    }),
  );
  vi.stubGlobal('fetch', fetch);
  return () => new URLSearchParams(fetch.mock.calls[0][1].body).get('scope');
}

function authorizeScope() {
  const url = teslaProvider.buildAuthorizeUrl({
    redirectUri,
    state: 'state',
    codeChallenge: 'challenge',
  });
  return new URL(url).searchParams.get('scope');
}

function exchange() {
  return teslaProvider.exchangeCode({
    redirectUri,
    code: 'code',
    codeVerifier: 'verifier',
  });
}

function refresh(previousScope: string) {
  return teslaProvider.refreshTokens({
    refreshToken: 'refresh',
    previousScope,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  env.TESLA_SEND_ITINERARY_ENABLED = false;
  env.TESLA_COMMAND_PROXY_URL = undefined;
});

describe('Tesla OAuth permissions', () => {
  it.each([
    [false, undefined],
    [false, 'https://proxy.example.test'],
    [true, undefined],
  ] as const)('keeps consent and exchange read-only with enabled=%s and proxy=%s', async (enabled, proxy) => {
    env.TESLA_SEND_ITINERARY_ENABLED = enabled;
    env.TESLA_COMMAND_PROXY_URL = proxy;
    expect(authorizeScope()).toBe(readOnly);
    const requested = mockTokens();
    expect((await exchange()).scope).toBe(readOnly);
    expect(requested()).toBe(readOnly);
    expect(teslaProvider.acceptsScope?.(withCommands)).toBe(false);
  });

  it('rejects an overprivileged response instead of saving a misleading scope', async () => {
    mockTokens(withCommands);
    await expect(exchange()).rejects.toMatchObject({
      code: 'unexpected_scope',
    });
  });

  it('does not upgrade a read-only grant on refresh after commands are enabled', async () => {
    env.TESLA_SEND_ITINERARY_ENABLED = true;
    env.TESLA_COMMAND_PROXY_URL = 'https://proxy.example.test';
    expect(authorizeScope()).toBe(withCommands);
    const requested = mockTokens();
    expect((await refresh(readOnly)).scope).toBe(readOnly);
    expect(requested()).toBe(readOnly);
    mockTokens(withCommands);
    await expect(refresh(readOnly)).rejects.toMatchObject({
      code: 'unexpected_scope',
    });
  });

  it('requires an explicit command grant and honors a narrower refresh response', async () => {
    env.TESLA_SEND_ITINERARY_ENABLED = true;
    env.TESLA_COMMAND_PROXY_URL = 'https://proxy.example.test';
    mockTokens();
    expect((await exchange()).scope).toBe(readOnly);
    mockTokens(withCommands);
    expect((await exchange()).scope).toBe(withCommands);
    const requested = mockTokens(readOnly);
    expect((await refresh(withCommands)).scope).toBe(readOnly);
    expect(requested()).toBe(withCommands);
  });
});
