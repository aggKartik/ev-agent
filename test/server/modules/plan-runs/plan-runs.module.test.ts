import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { Kysely } from 'kysely';
import { beforeEach, expect, it, vi } from 'vitest';
import { CommonModule } from '#/server/common/common.module';
import { env } from '#/server/common/config/env';
import type { Driver } from '#/server/common/http/driver';
import { CancelPlanRunCommand } from '#/server/modules/plan-runs/commands/cancel-plan-run.command';
import { ClaimPlanRunCommand } from '#/server/modules/plan-runs/commands/claim-plan-run.command';
import { CreatePlanRunCommand } from '#/server/modules/plan-runs/commands/create-plan-run.command';
import { ExpireStalePlanRunsCommand } from '#/server/modules/plan-runs/commands/expire-stale-plan-runs.command';
import { FinishPlanRunCommand } from '#/server/modules/plan-runs/commands/finish-plan-run.command';
import { PlanRunExecutor } from '#/server/modules/plan-runs/plan-run-executor.service';
import { PlanRunsModule } from '#/server/modules/plan-runs/plan-runs.module';
import { GetPlanRunStatusQuery } from '#/server/modules/plan-runs/queries/get-plan-run-status.query';
import {
  listenGuardedNestApp,
  registerNestHttpServer,
} from '#test/support/nestTestApp';
import { makePlanResult } from '#test/support/testFactories';

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  owned: vi.fn(),
  claim: vi.fn(),
  events: vi.fn(),
  cancel: vi.fn(),
  expire: vi.fn(),
  finish: vi.fn(),
}));

@Module({
  imports: [CommonModule, PlanRunsModule],
})
class PlanRunsHttpTestModule {}

const driver = { userId: 7, clerkUserId: 'driver', db: {} as Driver['db'] };
const result = makePlanResult();
const runId = '11111111-1111-4111-8111-111111111111';

let url = '';
registerNestHttpServer(
  () =>
    listenGuardedNestApp({
      module: PlanRunsHttpTestModule,
      driver,
      configureBuilder: (builder) =>
        builder
          .overrideProvider(Kysely)
          .useValue({})
          .overrideProvider(CreatePlanRunCommand)
          .useValue({ execute: mocks.reserve })
          .overrideProvider(ClaimPlanRunCommand)
          .useValue({ execute: mocks.claim })
          .overrideProvider(CancelPlanRunCommand)
          .useValue({ execute: mocks.cancel })
          .overrideProvider(FinishPlanRunCommand)
          .useValue({ execute: mocks.finish })
          .overrideProvider(ExpireStalePlanRunsCommand)
          .useValue({ execute: mocks.expire })
          .overrideProvider(GetPlanRunStatusQuery)
          .useValue({ execute: mocks.owned })
          .overrideProvider(PlanRunExecutor)
          .useValue({ claimedEvents: mocks.events }),
    }),
  '/api/plan-runs',
  (server) => {
    url = server.url;
  },
);
beforeEach(() => {
  vi.resetAllMocks();
  env.PLANNER_ENABLED = true;
  mocks.expire.mockResolvedValue(undefined);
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
  mocks.reserve.mockResolvedValue({ runId });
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
  expect(mocks.reserve).not.toHaveBeenCalled();
});

it('returns owner-scoped status without starting execution', async () => {
  mocks.owned.mockResolvedValue('running');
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
  expect(mocks.expire).toHaveBeenCalledOnce();
  expect(mocks.claim).not.toHaveBeenCalled();
  expect(mocks.events).not.toHaveBeenCalled();
});

it('hides missing and invalid run IDs as 404', async () => {
  mocks.owned.mockResolvedValue(undefined);
  expect((await fetch(`${url}/${runId}`)).status).toBe(404);
  expect((await fetch(`${url}/not-a-uuid`)).status).toBe(404);
});

it('claims before streaming NDJSON and writes one event per line', async () => {
  mocks.owned.mockResolvedValue('pending');
  mocks.claim.mockResolvedValue(result.request);
  mocks.events.mockImplementation(async function* () {
    yield { type: 'progress', percent: 5, label: 'Route preflight' };
    yield { type: 'result', result };
  });
  const response = await json(`/${runId}/execution`, 'POST', {});
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain(
    'application/x-ndjson',
  );
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(mocks.claim).toHaveBeenCalledOnce();
  const lines = (await response.text()).trim().split('\n');
  expect(lines.map((line) => JSON.parse(line))).toEqual([
    { type: 'progress', percent: 5, label: 'Route preflight' },
    { type: 'result', result },
  ]);
});

it('returns 409 for a duplicate or expired owned claim before headers', async () => {
  mocks.owned.mockResolvedValue('running');
  const response = await json(`/${runId}/execution`, 'POST', {});
  expect(response.status).toBe(409);
  expect(response.headers.get('content-type')).toContain(
    'application/problem+json',
  );
  expect(mocks.claim).not.toHaveBeenCalled();
});

it('returns 202 with a monitor representation while cancellation is unconfirmed', async () => {
  mocks.owned.mockResolvedValue('running');
  mocks.cancel.mockResolvedValue('canceling');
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
  mocks.owned.mockResolvedValue('pending');
  mocks.cancel.mockResolvedValue('canceled');
  const response = await json(`/${runId}`, 'PATCH', { status: 'canceled' });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: 'canceled' });
});

it('rejects canceling a completed run', async () => {
  mocks.owned.mockResolvedValue('completed');
  const response = await json(`/${runId}`, 'PATCH', { status: 'canceled' });
  expect(response.status).toBe(409);
  expect(mocks.cancel).not.toHaveBeenCalled();
});
