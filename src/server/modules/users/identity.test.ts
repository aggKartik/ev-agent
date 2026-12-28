import 'reflect-metadata';
import { clerkMiddleware } from '@clerk/express';
import { Test } from '@nestjs/testing';
import type { RequestHandler } from 'express';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { hasVehicle } from '#/server/capabilities/vehicles/store';
import { registerAllProviders } from '#/server/integrations';
import { teslaProvider } from '#/server/integrations/tesla/auth/provider';
import { generateChallenge } from '#/server/oauth/pkce';
import {
  deleteLinkedAccount,
  getLinkedStatus,
  upsertLinkedAccount,
} from '#/server/oauth/store';
import { db } from '#/server/platform/db';
import { configureHttp } from '#/server/platform/http/configure';
import { getOrLinkUserByClerkId } from '#/server/users';
import { IdentityModule } from './identity.module';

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
vi.mock('#/server/platform/db', () => ({ db: {} }));
vi.mock('#/lib/env', () => ({
  env: {
    NODE_ENV: 'test',
    OAUTH_BASE_URL: 'https://ev-agent.com/',
    TESLA_CLIENT_ID: 'test',
    TESLA_CLIENT_SECRET: 'test',
  },
}));
vi.mock('#/server/users', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/server/users')>()),
  getOrLinkUserByClerkId: vi.fn(async () => ({ id: 42 })),
}));
vi.mock('#/server/capabilities/vehicles/store', () => ({
  hasVehicle: vi.fn(async () => true),
}));
vi.mock('#/server/oauth/store', () => ({
  getLinkedStatus: vi.fn(async () => ({
    linked: false,
    scope: null,
    expiresAt: null,
  })),
  deleteLinkedAccount: vi.fn(),
  upsertLinkedAccount: vi.fn(),
}));

const cookie = '__session=test';
const origin = 'http://localhost:3000';
const session = { isAuthenticated: true, userId: 'user_test' };
let app: import('@nestjs/common').INestApplication;
let api: string;

beforeAll(async () => {
  vi.stubEnv(
    'OAUTH_TOKEN_ENCRYPTION_KEY',
    Buffer.alloc(32, 1).toString('base64'),
  );
  registerAllProviders();
  const module = await Test.createTestingModule({
    imports: [IdentityModule],
  }).compile();
  app = module.createNestApplication({ bodyParser: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  expect(clerkMiddleware).toHaveBeenCalledWith({
    authorizedParties: [origin, 'http://127.0.0.1:3000'],
  });
  api = `${await app.getUrl()}/api`;
});

beforeEach(() => {
  clerk.session.mockReturnValue(session);
  clerk.getUser.mockResolvedValue({ firstName: ' Ada ' });
  vi.mocked(getOrLinkUserByClerkId).mockClear();
});

afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('permits anonymous provider discovery only', async () => {
  const response = await fetch(`${api}/oauth/providers`);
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
  }
  clerk.session.mockReturnValueOnce({ isAuthenticated: false, userId: null });
  expect((await fetch(`${api}/me`, { headers: { cookie } })).status).toBe(401);
  expect(getOrLinkUserByClerkId).not.toHaveBeenCalled();
});

it('uses a single driver lookup and reads only the verified primary email on demand', async () => {
  clerk.getUser.mockClear();
  const response = await fetch(`${api}/me`, { headers: { cookie } });
  expect(await response.json()).toEqual({ firstName: 'Ada', onboarded: true });
  expect(response.headers.get('accept-patch')).toBe(
    'application/merge-patch+json',
  );
  expect(hasVehicle).toHaveBeenCalledWith(db, 42);
  expect(clerk.getUser).toHaveBeenCalledExactlyOnceWith(session.userId);
  expect(getOrLinkUserByClerkId).toHaveBeenCalledExactlyOnceWith(
    db,
    session.userId,
    expect.any(Function),
  );
  const resolveEmail = vi.mocked(getOrLinkUserByClerkId).mock.calls[0][2];
  const email = { id: 'primary', emailAddress: 'driver@example.org' };
  clerk.getUser.mockResolvedValueOnce({
    primaryEmailAddressId: email.id,
    emailAddresses: [email],
  });
  expect(await resolveEmail()).toBeNull();
  clerk.getUser.mockResolvedValueOnce({
    primaryEmailAddressId: email.id,
    emailAddresses: [{ ...email, verification: { status: 'verified' } }],
  });
  expect(await resolveEmail()).toBe(email.emailAddress);
});

function patch(body: unknown, headers: Record<string, string>) {
  return fetch(`${api}/me`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/merge-patch+json' },
    body: JSON.stringify(body),
  });
}

it('rejects cookie writes with missing or foreign origins before linking', async () => {
  for (const value of [
    '',
    'https://ev-agent.com',
    'http://localhost:3000.example.org',
  ]) {
    const headers: Record<string, string> = value
      ? { cookie, origin: value }
      : { cookie };
    expect((await patch({ firstName: 'Ada' }, headers)).status).toBe(403);
  }
  expect(getOrLinkUserByClerkId).not.toHaveBeenCalled();
});

it('validates merge patches, rejects extra fields and updates the Clerk identity', async () => {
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
  expect(clerk.updateUser).toHaveBeenCalledExactlyOnceWith(session.userId, {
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

it('validates providers and scopes status and repeated deletes to the driver', async () => {
  const path = `${api}/me/connections/`;
  expect((await fetch(`${path}unknown`, { headers: { cookie } })).status).toBe(
    422,
  );
  const response = await fetch(`${path}tesla`, { headers: { cookie } });
  expect(await response.json()).toEqual({
    linked: false,
    scope: null,
    expiresAt: null,
  });
  expect(getLinkedStatus).toHaveBeenCalledWith(db, teslaProvider, 42);
  for (let i = 0; i < 2; i++) {
    const deleted = await fetch(`${path}tesla`, {
      method: 'DELETE',
      headers: { cookie, origin: 'http://127.0.0.1:3000' },
    });
    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe('');
  }
  expect(deleteLinkedAccount).toHaveBeenCalledWith(db, 'tesla', 42);
});

it('binds signed state and PKCE to the current Clerk user and persists only a valid callback', async () => {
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
    headers: { cookie },
    redirect: 'manual',
  });
  expect(connect.status).toBe(302);
  const params = new URL(connect.headers.get('location') ?? '').searchParams;
  const redirectUri = 'https://ev-agent.com/api/oauth/tesla/callback';
  expect(params.get('redirect_uri')).toBe(redirectUri);
  const stateCookie = connect.headers.get('set-cookie') ?? '';
  expect(stateCookie).toContain('HttpOnly; SameSite=Lax');
  const signed = stateCookie.split(';')[0];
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
  clerk.session.mockReturnValueOnce({ ...session, userId: 'other' });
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
  expect(generateChallenge(exchange.mock.calls[0][0].codeVerifier)).toBe(
    params.get('code_challenge'),
  );
  expect(upsertLinkedAccount).toHaveBeenCalledExactlyOnceWith(
    db,
    'tesla',
    42,
    tokens,
  );
});
