import 'reflect-metadata';
import { clerkMiddleware } from '@clerk/express';
import { Test } from '@nestjs/testing';
import type { RequestHandler } from 'express';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { hasVehicle } from '#/server/capabilities/vehicles/store';
import { db } from '#/server/common/database';
import { configureHttp } from '#/server/common/http/configure';
import { teslaProvider } from '#/server/integrations/tesla/auth/provider';
import { authorizedParties } from '#/server/modules/users/authorizedParties';
import { IdentityModule } from '#/server/modules/users/identity.module';
import { generateChallenge } from '#/server/oauth/pkce';
import {
  deleteLinkedAccount,
  getLinkedStatus,
  upsertLinkedAccount,
} from '#/server/oauth/store';
import { getOrLinkUserByClerkId } from '#/server/users';

const clerk = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUser: vi.fn(),
  session: vi.fn(),
}));

vi.mock('@clerk/express', () => ({
  clerkClient: { users: clerk },
  clerkMiddleware: vi.fn(
    (): RequestHandler => (request, _response, next) => {
      Object.assign(request, { auth: clerk.session });
      next();
    },
  ),
  getAuth: clerk.session,
}));
vi.mock('#/server/common/database', () => ({ db: {} }));
vi.mock('#/server/common/config/env', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('#/server/common/config/env')>();
  return {
    ...actual,
    env: {
      ...actual.env,
      NODE_ENV: 'test',
      OAUTH_BASE_URL: 'https://ev-agent.com/',
      TESLA_CLIENT_ID: 'test',
      TESLA_CLIENT_SECRET: 'test',
    },
  };
});
vi.mock('#/server/users', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/server/users')>()),
  getOrLinkUserByClerkId: vi.fn(),
}));
vi.mock('#/server/capabilities/vehicles/store', () => ({
  hasVehicle: vi.fn(async () => true),
}));

type LinkedRow = {
  userId: number;
  provider: string;
  scope: string;
  expiresAt: Date;
};

const accounts: LinkedRow[] = [];

vi.mock('#/server/oauth/store', () => ({
  getLinkedStatus: vi.fn(
    async (_db: unknown, provider: { slug: string }, userId: number) => {
      const row = accounts.find(
        (account) =>
          account.userId === userId && account.provider === provider.slug,
      );
      if (!row) return { linked: false, scope: null, expiresAt: null };
      return { linked: true, scope: row.scope, expiresAt: row.expiresAt };
    },
  ),
  deleteLinkedAccount: vi.fn(
    async (_db: unknown, provider: string, userId: number) => {
      for (let i = accounts.length - 1; i >= 0; i -= 1) {
        if (
          accounts[i]?.userId === userId &&
          accounts[i]?.provider === provider
        ) {
          accounts.splice(i, 1);
        }
      }
    },
  ),
  upsertLinkedAccount: vi.fn(
    async (
      _db: unknown,
      provider: string,
      userId: number,
      tokens: { scope: string; expiresAt: Date },
    ) => {
      const existing = accounts.find(
        (account) => account.userId === userId && account.provider === provider,
      );
      if (existing) {
        existing.scope = tokens.scope;
        existing.expiresAt = tokens.expiresAt;
        return;
      }
      accounts.push({
        userId,
        provider,
        scope: tokens.scope,
        expiresAt: tokens.expiresAt,
      });
    },
  ),
}));

const cookie = '__session=test';
const origin = authorizedParties[0] ?? '';
const driverA = { isAuthenticated: true, userId: 'user_a' };
const driverB = { isAuthenticated: true, userId: 'user_b' };
const expiresAt = new Date('2026-06-01T12:00:00.000Z');

let app: import('@nestjs/common').INestApplication;
let api: string;

beforeAll(async () => {
  vi.stubEnv(
    'OAUTH_TOKEN_ENCRYPTION_KEY',
    Buffer.alloc(32, 1).toString('base64'),
  );
  const module = await Test.createTestingModule({
    imports: [IdentityModule],
  }).compile();
  app = module.createNestApplication({ bodyParser: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  expect(clerkMiddleware).toHaveBeenCalledWith({ authorizedParties });
  api = `${await app.getUrl()}/api`;
});

beforeEach(() => {
  accounts.splice(0, accounts.length);
  clerk.session.mockReturnValue(driverA);
  clerk.getUser.mockResolvedValue({ firstName: ' Ada ' });
  clerk.updateUser.mockResolvedValue({});
  vi.mocked(getOrLinkUserByClerkId).mockReset();
  vi.mocked(getOrLinkUserByClerkId).mockImplementation(
    async (_db, clerkUserId) => ({
      id: clerkUserId === 'user_b' ? 99 : 42,
    }),
  );
  vi.mocked(hasVehicle).mockResolvedValue(true);
});

afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('permits anonymous provider discovery only', async () => {
  const response = await fetch(`${api}/oauth/providers`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([
    {
      slug: 'tesla',
      label: teslaProvider.label,
      description: teslaProvider.description,
    },
  ]);
  for (const path of [
    '/me',
    '/me/connections/tesla',
    '/oauth/tesla/connect',
    '/oauth/tesla/callback',
  ]) {
    const denied = await fetch(api + path);
    expect(denied.status).toBe(401);
    expect(denied.headers.get('www-authenticate')).toBe('Bearer');
    expect(denied.headers.get('content-type')).toContain(
      'application/problem+json',
    );
  }
  clerk.session.mockReturnValueOnce({ isAuthenticated: false, userId: null });
  expect((await fetch(`${api}/me`, { headers: { cookie } })).status).toBe(401);
  expect(getOrLinkUserByClerkId).not.toHaveBeenCalled();
});

it('resolves the Clerk session to one internal driver per request', async () => {
  clerk.getUser.mockClear();
  const response = await fetch(`${api}/me`, { headers: { cookie } });
  expect(await response.json()).toEqual({ firstName: 'Ada', onboarded: true });
  expect(response.headers.get('accept-patch')).toBe(
    'application/merge-patch+json',
  );
  expect(hasVehicle).toHaveBeenCalledWith(db, 42);
  expect(getOrLinkUserByClerkId).toHaveBeenCalledExactlyOnceWith(
    db,
    driverA.userId,
    expect.any(Function),
  );
  const resolveEmail = vi.mocked(getOrLinkUserByClerkId).mock.calls[0]?.[2];
  expect(resolveEmail).toEqual(expect.any(Function));
  clerk.getUser.mockResolvedValueOnce({
    primaryEmailAddressId: 'primary',
    emailAddresses: [{ id: 'primary', emailAddress: 'driver@example.org' }],
  });
  expect(await resolveEmail?.()).toBe('driver@example.org');
});

function patch(body: unknown, headers: Record<string, string>) {
  return fetch(`${api}/me`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/merge-patch+json' },
    body: JSON.stringify(body),
  });
}

it('rejects cookie writes with missing or foreign origins before linking', async () => {
  for (const value of ['', 'https://evil.example', 'https://ev-agent.com']) {
    const headers: Record<string, string> = value
      ? { cookie, origin: value }
      : { cookie };
    expect((await patch({ firstName: 'Ada' }, headers)).status).toBe(403);
  }
  expect(getOrLinkUserByClerkId).not.toHaveBeenCalled();
});

it('validates merge patches and updates the Clerk identity', async () => {
  for (const body of [
    {},
    { firstName: null },
    { firstName: ' ' },
    { firstName: 'a'.repeat(65) },
    { firstName: 'Ada', userId: 8 },
  ]) {
    expect((await patch(body, { cookie, origin })).status).toBe(422);
  }
  const response = await patch({ firstName: ' Grace ' }, { cookie, origin });
  expect(await response.json()).toEqual({
    firstName: 'Grace',
    onboarded: true,
  });
  expect(clerk.updateUser).toHaveBeenCalledExactlyOnceWith(driverA.userId, {
    firstName: 'Grace',
  });
});

it('maps Clerk failures to safe problems on bearer writes', async () => {
  clerk.updateUser.mockRejectedValueOnce(new Error('sensitive'));
  const response = await patch(
    { firstName: 'Ada' },
    { authorization: 'Bearer test' },
  );
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain('sensitive');
});

it('allows bearer writes that also send an incidental cookie', async () => {
  const response = await patch(
    { firstName: 'Ada' },
    { authorization: 'Bearer test', cookie },
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    firstName: 'Ada',
    onboarded: true,
  });
});

it('still rejects cookie writes when Authorization is not a Clerk bearer token', async () => {
  expect(
    (await patch({ firstName: 'Ada' }, { cookie, authorization: 'Basic abc' }))
      .status,
  ).toBe(403);
  expect(getOrLinkUserByClerkId).not.toHaveBeenCalled();
});

it('returns unknown providers as 404 and unlinked connection status', async () => {
  const path = `${api}/me/connections/`;
  expect((await fetch(`${path}unknown`, { headers: { cookie } })).status).toBe(
    404,
  );
  const response = await fetch(`${path}tesla`, { headers: { cookie } });
  expect(await response.json()).toEqual({
    linked: false,
    scope: null,
    expiresAt: null,
  });
  expect(getLinkedStatus).toHaveBeenCalledWith(db, teslaProvider, 42);
  for (let i = 0; i < 2; i += 1) {
    const deleted = await fetch(`${path}tesla`, {
      method: 'DELETE',
      headers: { cookie, origin: 'http://127.0.0.1:3000' },
    });
    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe('');
  }
  expect(deleteLinkedAccount).toHaveBeenCalledWith(db, 'tesla', 42);
  const localhostOrigin = await fetch(`${path}tesla`, {
    method: 'DELETE',
    headers: { cookie, origin: 'http://localhost:3000' }, // pragma: allowlist secret
  });
  expect(localhostOrigin.status).toBe(204);
});

it('isolates connection rows to the authenticated driver', async () => {
  accounts.push({
    userId: 42,
    provider: 'tesla',
    scope: 'openid',
    expiresAt,
  });
  const owner = await fetch(`${api}/me/connections/tesla`, {
    headers: { cookie },
  });
  expect(await owner.json()).toEqual({
    linked: true,
    scope: 'openid',
    expiresAt: expiresAt.toISOString(),
  });

  clerk.session.mockReturnValue(driverB);
  const other = await fetch(`${api}/me/connections/tesla`, {
    headers: { cookie },
  });
  expect(await other.json()).toEqual({
    linked: false,
    scope: null,
    expiresAt: null,
  });
  const deleted = await fetch(`${api}/me/connections/tesla`, {
    method: 'DELETE',
    headers: { cookie, origin },
  });
  expect(deleted.status).toBe(204);
  expect(accounts).toEqual([
    { userId: 42, provider: 'tesla', scope: 'openid', expiresAt },
  ]);

  clerk.session.mockReturnValue(driverA);
  const stillLinked = await fetch(`${api}/me/connections/tesla`, {
    headers: { cookie },
  });
  expect(await stillLinked.json()).toMatchObject({ linked: true });
});

it('binds signed state and PKCE to the current Clerk user and ignores Host', async () => {
  const tokens = {
    accessToken: 'test',
    refreshToken: 'test',
    expiresAt: new Date(),
    scope: 'openid',
    tokenType: 'Bearer',
  };
  const exchange = vi
    .spyOn(teslaProvider, 'exchangeCode')
    .mockResolvedValue(tokens);
  const path = `${api}/oauth/tesla/`;
  const connect = await fetch(`${path}connect`, {
    headers: { cookie, host: 'evil.example' },
    redirect: 'manual',
  });
  expect(connect.status).toBe(302);
  const params = new URL(connect.headers.get('location') ?? '').searchParams;
  const redirectUri = 'https://ev-agent.com/api/oauth/tesla/callback';
  expect(params.get('redirect_uri')).toBe(redirectUri);
  const stateCookie = connect.headers.get('set-cookie') ?? '';
  expect(stateCookie).toContain('HttpOnly; SameSite=Lax');
  const signed = stateCookie.split(';')[0] ?? '';
  const query = `?code=test&state=${params.get('state')}`;
  async function callback(search: string, state = signed) {
    const response = await fetch(`${path}callback${search}`, {
      headers: { cookie: `${cookie}; ${state}` },
      redirect: 'manual',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    return response.headers.get('location');
  }
  expect(await callback(query, `${signed}x`)).toContain('reason=signature');
  expect(await callback(`${query}x`)).toContain('reason=state_mismatch');
  clerk.session.mockReturnValueOnce({ ...driverA, userId: 'other' });
  expect(await callback(query)).toContain('reason=user_mismatch');
  expect(await callback('?error=access_denied')).toContain(
    'reason=access_denied',
  );
  expect(exchange).not.toHaveBeenCalled();
  expect(upsertLinkedAccount).not.toHaveBeenCalled();
  vi.mocked(getOrLinkUserByClerkId).mockClear();
  expect(await callback(query)).toBe('/onboarding?connected=tesla');
  expect(getOrLinkUserByClerkId).toHaveBeenCalledTimes(1);
  expect(exchange).toHaveBeenCalledExactlyOnceWith({
    code: 'test',
    redirectUri,
    codeVerifier: expect.any(String),
  });
  expect(
    generateChallenge(exchange.mock.calls[0]?.[0].codeVerifier ?? ''),
  ).toBe(params.get('code_challenge'));
  expect(upsertLinkedAccount).toHaveBeenCalledExactlyOnceWith(
    db,
    'tesla',
    42,
    tokens,
  );
});
