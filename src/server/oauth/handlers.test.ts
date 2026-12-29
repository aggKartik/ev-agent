import { afterEach, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => vi.fn());

vi.mock('@clerk/tanstack-react-start/server', () => ({
  auth,
}));
vi.mock('#/lib/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#/lib/env')>();
  return {
    ...actual,
    env: {
      ...actual.env,
      OAUTH_BASE_URL: 'https://ev-agent.com/',
      TESLA_CLIENT_ID: 'test',
      TESLA_CLIENT_SECRET: 'test',
    },
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('keeps the Start connect handler on TanStack auth and configured redirects', async () => {
  vi.stubEnv(
    'OAUTH_TOKEN_ENCRYPTION_KEY',
    Buffer.alloc(32, 1).toString('base64'),
  );
  auth.mockResolvedValue({ isAuthenticated: true, userId: 'user_start' });
  const { handleOAuthConnect, handleOAuthCallback } = await import(
    './handlers'
  );

  const connect = await handleOAuthConnect(
    'tesla',
    new Request('http://evil.example/api/oauth/tesla/connect'),
  );
  expect(connect.status).toBe(302);
  const location = connect.headers.get('location') ?? '';
  expect(new URL(location).searchParams.get('redirect_uri')).toBe(
    'https://ev-agent.com/api/oauth/tesla/callback',
  );
  expect(connect.headers.get('set-cookie')).toContain('oauth_state=');

  auth.mockResolvedValue({ isAuthenticated: false, userId: null });
  const denied = await handleOAuthConnect(
    'tesla',
    new Request('http://localhost/api/oauth/tesla/connect'),
  );
  expect(denied.status).toBe(401);

  auth.mockResolvedValue({ isAuthenticated: true, userId: 'user_start' });
  const unknown = await handleOAuthCallback(
    'unknown',
    new Request('http://localhost/api/oauth/unknown/callback'),
  );
  expect(unknown.status).toBe(404);
});
