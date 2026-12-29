import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { env } from '#/lib/env';
import { configureHttp } from '#/server/platform/http/configure';
import type { Driver, DriverRequest } from '#/server/platform/http/driver';
import { makePlanResult } from '#/shared/plan/testFactories';
import { PlanRunsModule } from './plan-runs.module';
import { claimedPlanRunEvents } from './planRunStream';
import { waitForPlanCancellation } from './runCancellation';
import {
  claimPlanRun,
  getOwnedPlanRunStatus,
  requestPlanCancellation,
  reservePlanRun,
} from './runStore';

vi.mock('./runStore', () => ({
  claimPlanRun: vi.fn(),
  finishPlanRun: vi.fn(),
  getOwnedPlanRunStatus: vi.fn(),
  requestPlanCancellation: vi.fn(),
  reservePlanRun: vi.fn(),
}));
vi.mock('./planRunStream', () => ({
  claimedPlanRunEvents: vi.fn(),
}));
vi.mock('./runCancellation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./runCancellation')>();
  return { ...actual, waitForPlanCancellation: vi.fn() };
});

const driver = { userId: 7, clerkUserId: 'driver', db: {} as Driver['db'] };
const result = makePlanResult();
const runId = '11111111-1111-4111-8111-111111111111';
const reserve = vi.mocked(reservePlanRun);
const owned = vi.mocked(getOwnedPlanRunStatus);
const claim = vi.mocked(claimPlanRun);
const events = vi.mocked(claimedPlanRunEvents);
const requestCancel = vi.mocked(requestPlanCancellation);
const waitCancel = vi.mocked(waitForPlanCancellation);

async function createServer() {
  const module = await Test.createTestingModule({
    imports: [PlanRunsModule],
  }).compile();
  const app = module.createNestApplication({ bodyParser: false });
  configureHttp(app);
  // biome-ignore lint/correctness/useHookAtTopLevel: Nest application configuration
  app.useGlobalGuards({
    canActivate(context) {
      context.switchToHttp().getRequest<DriverRequest>().driver = driver;
      return true;
    },
  });
  await app.listen(0, '127.0.0.1');
  return app;
}

let app: Awaited<ReturnType<typeof createServer>>;
let url: string;

beforeAll(async () => {
  app = await createServer();
  url = `${await app.getUrl()}/api/plan-runs`;
});
afterAll(async () => {
  await app?.close();
});
beforeEach(() => {
  vi.resetAllMocks();
  env.PLANNER_ENABLED = true;
});

function json(path: string, method: string, body?: unknown) {
  return fetch(`${url}${path}`, {
    method,
    headers: {
      'Content-Type':
        method === 'PATCH'
          ? 'application/merge-patch+json'
          : 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

it('reserves a pending run with Location and only valid links', async () => {
  reserve.mockResolvedValue({ runId });
  const response = await json('', 'POST', result.request);
  expect(response.status).toBe(201);
  expect(response.headers.get('location')).toBe(`/api/plan-runs/${runId}`);
  expect(await response.json()).toEqual({
    runId,
    status: 'pending',
    links: {
      self: { href: `/api/plan-runs/${runId}`, method: 'GET' },
      execution: {
        href: `/api/plan-runs/${runId}/execution`,
        method: 'POST',
      },
      cancellation: { href: `/api/plan-runs/${runId}`, method: 'PATCH' },
    },
  });
});

it('rejects reserve when planning is disabled', async () => {
  env.PLANNER_ENABLED = false;
  const response = await json('', 'POST', result.request);
  expect(response.status).toBe(503);
  expect(reserve).not.toHaveBeenCalled();
});

it('returns owner-scoped status without starting execution', async () => {
  owned.mockResolvedValue('running');
  const response = await fetch(`${url}/${runId}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    runId,
    status: 'running',
    links: {
      self: { href: `/api/plan-runs/${runId}`, method: 'GET' },
      cancellation: { href: `/api/plan-runs/${runId}`, method: 'PATCH' },
    },
  });
  expect(claim).not.toHaveBeenCalled();
  expect(events).not.toHaveBeenCalled();
});

it('hides missing and invalid run IDs as 404', async () => {
  owned.mockResolvedValue(undefined);
  expect((await fetch(`${url}/${runId}`)).status).toBe(404);
  expect((await fetch(`${url}/not-a-uuid`)).status).toBe(404);
});

it('claims before streaming NDJSON and writes one event per line', async () => {
  owned.mockResolvedValue('pending');
  claim.mockResolvedValue(result.request);
  events.mockImplementation(async function* () {
    yield { type: 'progress', percent: 5, label: 'Route preflight' };
    yield { type: 'result', result };
  });
  const response = await json(`/${runId}/execution`, 'POST', {});
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain(
    'application/x-ndjson',
  );
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(claim).toHaveBeenCalledOnce();
  const lines = (await response.text()).trim().split('\n');
  expect(lines.map((line) => JSON.parse(line))).toEqual([
    { type: 'progress', percent: 5, label: 'Route preflight' },
    { type: 'result', result },
  ]);
});

it('returns 409 for a duplicate or expired owned claim before headers', async () => {
  owned.mockResolvedValue('running');
  const response = await json(`/${runId}/execution`, 'POST', {});
  expect(response.status).toBe(409);
  expect(response.headers.get('content-type')).toContain(
    'application/problem+json',
  );
  expect(claim).not.toHaveBeenCalled();
});

it('returns 202 with a monitor representation while cancellation is unconfirmed', async () => {
  owned.mockResolvedValue('running');
  requestCancel.mockResolvedValue('canceling');
  waitCancel.mockResolvedValue('canceling');
  const response = await json(`/${runId}`, 'PATCH', { status: 'canceled' });
  expect(response.status).toBe(202);
  expect(await response.json()).toMatchObject({
    runId,
    status: 'canceling',
    links: { self: { href: `/api/plan-runs/${runId}`, method: 'GET' } },
  });
});

it('allows cancellation while new runs are disabled', async () => {
  env.PLANNER_ENABLED = false;
  owned.mockResolvedValue('pending');
  requestCancel.mockResolvedValue('canceled');
  waitCancel.mockResolvedValue('canceled');
  const response = await json(`/${runId}`, 'PATCH', { status: 'canceled' });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: 'canceled' });
});

it('rejects canceling a completed run', async () => {
  owned.mockResolvedValue('completed');
  const response = await json(`/${runId}`, 'PATCH', { status: 'canceled' });
  expect(response.status).toBe(409);
  expect(requestCancel).not.toHaveBeenCalled();
});
