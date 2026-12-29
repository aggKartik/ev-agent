import 'reflect-metadata';
import { clerkMiddleware } from '@clerk/express';
import { Test } from '@nestjs/testing';
import type { RequestHandler } from 'express';
import { Kysely } from 'kysely';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { CommonModule } from '#/server/common/common.module';
import { configureHttp } from '#/server/common/http/configure';
import { AuthModule } from '#/server/modules/auth/auth.module';
import { EnsureDriverCommand } from '#/server/modules/auth/commands/ensure-driver.command';
import { authorizedParties } from '#/server/modules/auth/helpers/authorized-parties';
import { generateChallenge } from '#/server/modules/oauth/helpers/pkce';
import { OAuthModule } from '#/server/modules/oauth/oauth.module';
import { ProfileModule } from '#/server/modules/profile/profile.module';
import { teslaProvider } from '#/server/modules/tesla/clients/tesla-oauth.client';
import { TeslaModule } from '#/server/modules/tesla/tesla.module';
import { HasVehicleQuery } from '#/server/modules/vehicles/queries/has-vehicle.query';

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

type LinkedRow = {
  userId: number;
  provider: string;
  scope: string;
  expiresAt: Date;
};

const accounts: LinkedRow[] = [];
const ensureDriver = { execute: vi.fn() };
const hasVehicle = { execute: vi.fn(async () => true) };

function fakeDb() {
  const matches = (row: LinkedRow, filters: Array<[string, string, unknown]>) =>
    filters.every(([column, , value]) => {
      if (column === 'userId') return row.userId === value;
      if (column === 'provider') return row.provider === value;
      return true;
    });

  return {
    selectFrom: () => ({
      select: () => {
        const filters: Array<[string, string, unknown]> = [];
        const chain = {
          where: (column: string, op: string, value: unknown) => {
            filters.push([column, op, value]);
            return chain;
          },
          executeTakeFirst: async () => {
            const row = accounts.find((account) => matches(account, filters));
            return row
              ? { scope: row.scope, expiresAt: row.expiresAt }
              : undefined;
          },
        };
        return chain;
      },
    }),
    insertInto: () => ({
      values: (row: {
        provider: string;
        userId: number;
        scope: string;
        expiresAt: Date;
      }) => ({
        onConflict: (
          build: (oc: {
            columns: (cols: string[]) => {
              doUpdateSet: (values: unknown) => unknown;
            };
          }) => unknown,
        ) => {
          build({
            columns: () => ({
              doUpdateSet: () => undefined,
            }),
          });
          return {
            execute: async () => {
              const existing = accounts.find(
                (account) =>
                  account.userId === row.userId &&
                  account.provider === row.provider,
              );
              if (existing) {
                existing.scope = row.scope;
                existing.expiresAt = row.expiresAt;
                return;
              }
              accounts.push({
                userId: row.userId,
                provider: row.provider,
                scope: row.scope,
                expiresAt: row.expiresAt,
              });
            },
          };
        },
      }),
    }),
    deleteFrom: () => {
      const filters: Array<[string, string, unknown]> = [];
      const chain = {
        where: (column: string, op: string, value: unknown) => {
          filters.push([column, op, value]);
          return chain;
        },
        execute: async () => {
          for (let i = accounts.length - 1; i >= 0; i -= 1) {
            const account = accounts[i];
            if (account && matches(account, filters)) accounts.splice(i, 1);
          }
        },
      };
      return chain;
    },
  };
}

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
    imports: [
      CommonModule,
      AuthModule,
      ProfileModule,
      OAuthModule,
      TeslaModule,
    ],
  })
    .overrideProvider(Kysely)
    .useValue(fakeDb())
    .overrideProvider(EnsureDriverCommand)
    .useValue(ensureDriver)
    .overrideProvider(HasVehicleQuery)
    .useValue(hasVehicle)
    .compile();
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
  ensureDriver.execute.mockReset();
  ensureDriver.execute.mockImplementation(async ({ clerkUserId }) => ({
    id: clerkUserId === 'user_b' ? 99 : 42,
  }));
  hasVehicle.execute.mockResolvedValue(true);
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
  expect(ensureDriver.execute).not.toHaveBeenCalled();
});

it('resolves the Clerk session to one internal driver per request', async () => {
  clerk.getUser.mockClear();
  const response = await fetch(`${api}/me`, { headers: { cookie } });
  expect(await response.json()).toEqual({ firstName: 'Ada', onboarded: true });
  expect(response.headers.get('accept-patch')).toBe(
    'application/merge-patch+json',
  );
  expect(hasVehicle.execute).toHaveBeenCalledWith({ userId: 42 });
  expect(ensureDriver.execute).toHaveBeenCalledExactlyOnceWith({
    clerkUserId: driverA.userId,
  });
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
  expect(ensureDriver.execute).not.toHaveBeenCalled();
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
  expect(ensureDriver.execute).not.toHaveBeenCalled();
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
  for (let i = 0; i < 2; i += 1) {
    const deleted = await fetch(`${path}tesla`, {
      method: 'DELETE',
      headers: { cookie, origin: 'http://127.0.0.1:3000' },
    });
    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe('');
  }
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
  expect(accounts).toEqual([]);
  ensureDriver.execute.mockClear();
  expect(await callback(query)).toBe('/onboarding?connected=tesla');
  expect(ensureDriver.execute).toHaveBeenCalledTimes(1);
  expect(exchange).toHaveBeenCalledExactlyOnceWith({
    code: 'test',
    redirectUri,
    codeVerifier: expect.any(String),
  });
  expect(
    generateChallenge(exchange.mock.calls[0]?.[0].codeVerifier ?? ''),
  ).toBe(params.get('code_challenge'));
  expect(accounts).toEqual([
    {
      userId: 42,
      provider: 'tesla',
      scope: 'openid',
      expiresAt: tokens.expiresAt,
    },
  ]);
});
