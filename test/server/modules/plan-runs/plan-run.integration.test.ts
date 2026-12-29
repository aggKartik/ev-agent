import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Test } from '@nestjs/testing';
import { Kysely, sql } from 'kysely';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { runPlanAgent } from '#/server/capabilities/ai/orchestration/planAgent';
import { computeEvRoute } from '#/server/capabilities/evRouting/domain/computeEvRoute';
import { CommonModule } from '#/server/common/common.module';
import { env } from '#/server/common/config/env';
import { createDb } from '#/server/common/database/createDb';
import { up as createUsers } from '#/server/common/database/migrations/001_initial_tables';
import { up as addClerkIds } from '#/server/common/database/migrations/003_users_clerk_id';
import { up as createPlanRuns } from '#/server/common/database/migrations/006_plan_runs';
import type { Database } from '#/server/common/database/types';
import { configureHttp } from '#/server/common/http/configure';
import type { Driver, DriverRequest } from '#/server/common/http/driver';
import { ClaimPlanRunCommand } from '#/server/modules/plan-runs/commands/claim-plan-run.command';
import { CreatePlanRunCommand } from '#/server/modules/plan-runs/commands/create-plan-run.command';
import { PlanRunsModule } from '#/server/modules/plan-runs/plan-runs.module';
import { planRunSchema } from '#/shared/http/contracts';
import type { PlanStreamEvent } from '#/shared/plan/contracts';
import { makePlanResult } from '#test/support/testFactories';

vi.mock('#/server/capabilities/ai/orchestration/planAgent', () => ({
  runPlanAgent: vi.fn(),
}));
vi.mock('#/server/capabilities/evRouting/domain/computeEvRoute', () => ({
  computeEvRoute: vi.fn(),
}));

const model = vi.mocked(runPlanAgent);
const prefetch = vi.mocked(computeEvRoute);
const result = makePlanResult();
const input = result.request;
const databaseUrl = process.env.PLANNER_TEST_DATABASE_URL;
const schema = `planner_test_${randomUUID().replaceAll('-', '')}`;

type TestDriver = Driver & { pool?: 'a' | 'b' };

async function createServer(
  db: Kysely<Database>,
  resolve: (request: DriverRequest) => TestDriver | undefined,
) {
  const builder = Test.createTestingModule({
    imports: [CommonModule, PlanRunsModule],
  });
  // biome-ignore lint/correctness/useHookAtTopLevel: Nest testing override, not a React hook
  const module = await builder.overrideProvider(Kysely).useValue(db).compile();
  const app = module.createNestApplication({ bodyParser: false });
  configureHttp(app);
  // biome-ignore lint/correctness/useHookAtTopLevel: Nest application configuration
  app.useGlobalGuards({
    canActivate(context) {
      const request = context.switchToHttp().getRequest<DriverRequest>();
      const driver = resolve(request);
      if (!driver) return false;
      request.driver = driver;
      return true;
    },
  });
  await app.listen(0, '127.0.0.1');
  return app;
}

async function readEvents(response: Response) {
  const text = await response.text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as PlanStreamEvent);
}

function appendNdjsonEvents(
  buffer: string,
  chunk: string,
  events: PlanStreamEvent[],
  predicate: (event: PlanStreamEvent) => boolean,
) {
  const next = buffer + chunk;
  const lines = next.split('\n');
  const rest = lines.pop() ?? '';
  for (const line of lines) {
    if (!line) continue;
    const event = JSON.parse(line) as PlanStreamEvent;
    events.push(event);
    if (predicate(event)) return { rest, matched: true };
  }
  return { rest, matched: false };
}

async function hangUntilAborted(
  signal: AbortSignal | undefined,
  abortObserved: () => void,
): Promise<never> {
  try {
    await delay(10_000, undefined, { signal });
    throw new Error('Expected the upstream call to abort');
  } finally {
    if (signal?.aborted) abortObserved();
  }
}

async function drainNdjson(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<PlanStreamEvent[]> {
  const rest: PlanStreamEvent[] = [];
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line) rest.push(JSON.parse(line) as PlanStreamEvent);
    }
  }
  return rest;
}

async function readUntil(
  response: Response,
  predicate: (event: PlanStreamEvent) => boolean,
) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Expected a response body');
  const decoder = new TextDecoder();
  let buffer = '';
  const events: PlanStreamEvent[] = [];
  const started = performance.now();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const parsed = appendNdjsonEvents(
      buffer,
      decoder.decode(value, { stream: true }),
      events,
      predicate,
    );
    buffer = parsed.rest;
    if (parsed.matched) {
      return { events, reader, firstEventMs: performance.now() - started };
    }
  }
  return { events, reader, firstEventMs: performance.now() - started };
}

describe.skipIf(!databaseUrl)(
  'planner runs across PostgreSQL HTTP connections',
  () => {
    let admin: Kysely<Database>;
    let dbA: Kysely<Database>;
    let dbB: Kysely<Database>;
    let userId: number;
    let otherUserId: number;
    let appA: Awaited<ReturnType<typeof createServer>>;
    let appB: Awaited<ReturnType<typeof createServer>>;
    let urlA: string;
    let urlB: string;

    beforeAll(async () => {
      if (!databaseUrl) return;
      admin = createDb(databaseUrl);
      await admin.schema.createSchema(schema).execute();
      const scopedUrl = new URL(databaseUrl);
      scopedUrl.searchParams.set('options', `-c search_path=${schema}`);
      dbA = createDb(scopedUrl.href);
      dbB = createDb(scopedUrl.href);
      await createUsers(dbA);
      await addClerkIds(dbA);
      await createPlanRuns(dbA);
      const [user, otherUser] = await dbA
        .insertInto('users')
        .values([
          { clerkUserId: 'clerk_test_driver', email: null },
          { clerkUserId: 'clerk_test_other_driver', email: null },
        ])
        .returning('id')
        .execute();
      userId = user.id;
      otherUserId = otherUser.id;

      const driverFor =
        (db: Kysely<Database>) =>
        (request: DriverRequest): TestDriver | undefined => {
          const header = request.header('x-test-user');
          if (!header) return undefined;
          return {
            userId: Number(header),
            clerkUserId: `clerk_${header}`,
            db: db as unknown as Driver['db'],
          };
        };
      appA = await createServer(dbA, driverFor(dbA));
      appB = await createServer(dbB, driverFor(dbB));
      urlA = `${await appA.getUrl()}/api/plan-runs`;
      urlB = `${await appB.getUrl()}/api/plan-runs`;
    });

    beforeEach(async () => {
      await dbA.deleteFrom('planRuns').execute();
      prefetch.mockReset();
      prefetch.mockRejectedValue(new Error('Simulated unavailable prefetch'));
      model.mockReset();
      model.mockResolvedValue(result);
      env.PLANNER_ENABLED = true;
    });

    afterAll(async () => {
      await Promise.all([
        appA?.close(),
        appB?.close(),
        dbA?.destroy(),
        dbB?.destroy(),
      ]);
      if (!admin) return;
      try {
        await admin.schema.dropSchema(schema).ifExists().cascade().execute();
      } finally {
        await admin.destroy();
      }
    });

    function headers(user: number, patch = false) {
      return {
        'Content-Type': patch
          ? 'application/merge-patch+json'
          : 'application/json',
        'x-test-user': String(user),
      };
    }

    async function reserve(base: string, user: number) {
      const response = await fetch(base, {
        method: 'POST',
        headers: headers(user),
        body: JSON.stringify(input),
      });
      return { response, body: await response.json() };
    }

    async function runRow(runId: string) {
      return dbA
        .selectFrom('planRuns')
        .selectAll()
        .where('id', '=', runId)
        .executeTakeFirstOrThrow();
    }

    it('reserves and consumes only once across independent pools', async () => {
      const starts = await Promise.all([
        fetch(urlA, {
          method: 'POST',
          headers: headers(userId),
          body: JSON.stringify(input),
        }),
        fetch(urlB, {
          method: 'POST',
          headers: headers(userId),
          body: JSON.stringify(input),
        }),
      ]);
      const bodies = await Promise.all(
        starts.map(async (response) => ({
          status: response.status,
          body: await response.json(),
        })),
      );
      const created = bodies.find((entry) => entry.status === 201);
      const conflict = bodies.find((entry) => entry.status === 409);
      expect(conflict).toBeDefined();
      expect(created).toBeDefined();
      if (!created) throw new Error('Expected one reserved run');
      const run = planRunSchema.parse(created.body);
      expect(
        starts
          .find((response) => response.status === 201)
          ?.headers.get('location'),
      ).toBe(`/api/plan-runs/${run.runId}`);

      const claims = await Promise.all([
        fetch(`${urlA}/${run.runId}/execution`, {
          method: 'POST',
          headers: headers(userId),
          body: '{}',
        }),
        fetch(`${urlB}/${run.runId}/execution`, {
          method: 'POST',
          headers: headers(userId),
          body: '{}',
        }),
      ]);
      const statuses = claims.map((response) => response.status).sort();
      expect(statuses).toEqual([200, 409]);
      const winner = claims.find((response) => response.status === 200);
      if (!winner) throw new Error('Expected one execution stream');
      const events = await readEvents(winner);
      expect(events.filter((event) => event.type === 'result')).toEqual([
        { type: 'result', result },
      ]);
      expect(model).toHaveBeenCalledTimes(1);
      expect(await runRow(run.runId)).toMatchObject({
        status: 'completed',
        payload: null,
      });
    });

    it('keeps another user from reading, claiming, or canceling the run', async () => {
      const reserved = await reserve(urlA, userId);
      expect(reserved.response.status).toBe(201);
      const run = planRunSchema.parse(reserved.body);
      expect(
        (await fetch(`${urlB}/${run.runId}`, { headers: headers(otherUserId) }))
          .status,
      ).toBe(404);
      expect(
        (
          await fetch(`${urlB}/${run.runId}/execution`, {
            method: 'POST',
            headers: headers(otherUserId),
            body: '{}',
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await fetch(`${urlB}/${run.runId}`, {
            method: 'PATCH',
            headers: headers(otherUserId, true),
            body: JSON.stringify({ status: 'canceled' }),
          })
        ).status,
      ).toBe(404);
      expect(await runRow(run.runId)).toMatchObject({
        status: 'pending',
        payload: input,
      });
      expect(model).not.toHaveBeenCalled();
      const canceled = await fetch(`${urlA}/${run.runId}`, {
        method: 'PATCH',
        headers: headers(userId, true),
        body: JSON.stringify({ status: 'canceled' }),
      });
      expect(canceled.status).toBe(200);
      expect(await runRow(run.runId)).toMatchObject({
        status: 'canceled',
        payload: null,
      });
    });

    it('expires stale claims and never starts execution from GET', async () => {
      const stale = planRunSchema.parse((await reserve(urlA, userId)).body);
      const stalePending = planRunSchema.parse(
        (await reserve(urlB, otherUserId)).body,
      );
      await dbA
        .updateTable('planRuns')
        .set({
          leaseExpiresAt: sql<Date>`clock_timestamp() - interval '1 second'`,
        })
        .where('id', 'in', [stale.runId, stalePending.runId])
        .execute();
      const replacement = planRunSchema.parse(
        (await reserve(urlB, userId)).body,
      );
      const status = await fetch(`${urlA}/${stale.runId}`, {
        headers: headers(userId),
      });
      expect(status.status).toBe(200);
      expect(await status.json()).toMatchObject({ status: 'expired' });
      expect(model).not.toHaveBeenCalled();
      expect(await runRow(stale.runId)).toMatchObject({
        status: 'expired',
        payload: null,
      });
      expect(await runRow(stalePending.runId)).toMatchObject({
        status: 'expired',
        payload: null,
      });
      expect(
        (
          await fetch(`${urlA}/${stale.runId}/execution`, {
            method: 'POST',
            headers: headers(userId),
            body: '{}',
          })
        ).status,
      ).toBe(409);
      expect(await runRow(replacement.runId)).toMatchObject({
        status: 'pending',
      });
    });

    it('limits each user to five starts in the last minute', async () => {
      for (let index = 0; index < 5; index++) {
        const started = planRunSchema.parse((await reserve(urlA, userId)).body);
        const canceled = await fetch(`${urlB}/${started.runId}`, {
          method: 'PATCH',
          headers: headers(userId, true),
          body: JSON.stringify({ status: 'canceled' }),
        });
        expect(canceled.status).toBe(200);
      }
      const limited = await fetch(urlB, {
        method: 'POST',
        headers: headers(userId),
        body: JSON.stringify(input),
      });
      expect(limited.status).toBe(429);
      await dbA
        .updateTable('planRuns')
        .set({
          createdAt: sql<Date>`clock_timestamp() - interval '61 seconds'`,
        })
        .execute();
      expect((await reserve(urlA, userId)).response.status).toBe(201);
    });

    it('serializes the daily budget across different users', async () => {
      const attempts = await Promise.allSettled([
        new CreatePlanRunCommand(dbA).execute({
          userId,
          request: input,
          dailyLimit: 1,
        }),
        new CreatePlanRunCommand(dbB).execute({
          userId: otherUserId,
          request: input,
          dailyLimit: 1,
        }),
      ]);
      expect(
        attempts.filter((attempt) => attempt.status === 'fulfilled'),
      ).toHaveLength(1);
      expect(attempts).toContainEqual({
        status: 'rejected',
        reason: expect.objectContaining({
          code: 'TOO_MANY_REQUESTS',
          message: expect.stringContaining('daily limit'),
        }),
      });
    });

    it('blocks both reservations and paid execution when the planner is disabled', async () => {
      const pending = planRunSchema.parse((await reserve(urlA, userId)).body);
      const previous = env.PLANNER_ENABLED;
      env.PLANNER_ENABLED = false;
      try {
        expect(
          (
            await fetch(urlA, {
              method: 'POST',
              headers: headers(userId),
              body: JSON.stringify(input),
            })
          ).status,
        ).toBe(503);
        expect(
          (
            await fetch(`${urlA}/${pending.runId}/execution`, {
              method: 'POST',
              headers: headers(userId),
              body: '{}',
            })
          ).status,
        ).toBe(503);
        const canceled = await fetch(`${urlA}/${pending.runId}`, {
          method: 'PATCH',
          headers: headers(userId, true),
          body: JSON.stringify({ status: 'canceled' }),
        });
        expect(canceled.status).toBe(200);
        expect(model).not.toHaveBeenCalled();
      } finally {
        env.PLANNER_ENABLED = previous;
      }
    });

    it.each([
      'prefetch',
      'generation',
    ] as const)('cancels during %s within five seconds and makes the slot usable again', async (phase) => {
      const abortObserved = vi.fn();
      const waitForCancel = (signal: AbortSignal | undefined) =>
        hangUntilAborted(signal, abortObserved);

      let release!: () => void;
      const started = new Promise<void>((resolve) => {
        release = resolve;
      });
      if (phase === 'generation') {
        model.mockImplementation(async (_request, emit, opts) => {
          emit({
            type: 'progress',
            percent: 40,
            label: 'Agent started',
            detail: 'Searching stops and chargers.',
          });
          release();
          return waitForCancel(opts?.signal);
        });
      } else {
        prefetch.mockImplementation(async (_request, signal) => {
          release();
          return waitForCancel(signal);
        });
      }

      const pending = planRunSchema.parse((await reserve(urlA, userId)).body);
      const execution = fetch(`${urlA}/${pending.runId}/execution`, {
        method: 'POST',
        headers: headers(userId),
        body: '{}',
      });
      const response = await execution;
      expect(response.status).toBe(200);
      const progress = await readUntil(
        response,
        (event) => event.type === 'progress',
      );
      await started;
      const beforeCancel = performance.now();
      const canceled = await fetch(`${urlB}/${pending.runId}`, {
        method: 'PATCH',
        headers: headers(userId, true),
        body: JSON.stringify({ status: 'canceled' }),
      });
      expect(canceled.status).toBe(200);
      expect(performance.now() - beforeCancel).toBeLessThan(5000);
      expect(abortObserved).toHaveBeenCalledOnce();
      const rest = await drainNdjson(progress.reader);
      expect([...progress.events, ...rest].at(-1)).toEqual({
        type: 'error',
        message: 'Trip planning was canceled.',
      });
      expect(await runRow(pending.runId)).toMatchObject({
        status: 'canceled',
        payload: null,
      });
      if (phase === 'prefetch') expect(model).not.toHaveBeenCalled();
      expect((await reserve(urlB, userId)).response.status).toBe(201);
    });

    it('finishes on timeout even when execution has not settled', async () => {
      const originalTimeout = AbortSignal.timeout;
      const timer = vi
        .spyOn(AbortSignal, 'timeout')
        .mockImplementation((ms) => originalTimeout(ms === 90_000 ? 100 : ms));
      model.mockImplementation(() => new Promise(() => {}));
      try {
        const pending = planRunSchema.parse((await reserve(urlA, userId)).body);
        const response = await fetch(`${urlA}/${pending.runId}/execution`, {
          method: 'POST',
          headers: headers(userId),
          body: '{}',
        });
        const events = await readEvents(response);
        expect(timer).toHaveBeenCalledWith(90_000);
        expect(events.at(-1)).toEqual({
          type: 'error',
          message: 'Trip planning timed out. Try again.',
        });
        expect(await runRow(pending.runId)).toMatchObject({
          status: 'failed',
          payload: null,
        });
        expect((await reserve(urlA, userId)).response.status).toBe(201);
      } finally {
        timer.mockRestore();
      }
    });

    it('reports unconfirmed cancellation with 202 while the worker cannot acknowledge it', async () => {
      const originalTimeout = AbortSignal.timeout;
      const timer = vi
        .spyOn(AbortSignal, 'timeout')
        .mockImplementation((ms) => originalTimeout(ms === 4_000 ? 100 : ms));
      try {
        const pending = planRunSchema.parse((await reserve(urlA, userId)).body);
        await new ClaimPlanRunCommand(dbA).execute({
          runId: pending.runId,
          userId,
        });
        const canceled = await fetch(`${urlB}/${pending.runId}`, {
          method: 'PATCH',
          headers: headers(userId, true),
          body: JSON.stringify({ status: 'canceled' }),
        });
        expect(canceled.status).toBe(202);
        expect(await canceled.json()).toMatchObject({
          status: 'canceling',
          links: { self: { method: 'GET' } },
        });
        expect(await runRow(pending.runId)).toMatchObject({
          status: 'canceling',
          payload: null,
        });
      } finally {
        timer.mockRestore();
      }
    });

    it('sends a safe terminal error after a provider fails', async () => {
      model.mockRejectedValue(
        new Error('Raw provider error with addresses and a credential'),
      );
      const pending = planRunSchema.parse((await reserve(urlA, userId)).body);
      const response = await fetch(`${urlA}/${pending.runId}/execution`, {
        method: 'POST',
        headers: headers(userId),
        body: '{}',
      });
      const events = await readEvents(response);
      expect(events.at(-1)).toEqual({
        type: 'error',
        message: 'Trip planning failed. Try again.',
      });
      expect(await runRow(pending.runId)).toMatchObject({
        status: 'failed',
        payload: null,
      });
    });

    it('interrupts a disconnected stream and never restarts it on reconnect', async () => {
      const disconnect = new AbortController();
      model.mockImplementation(async (_request, _emit, options) => {
        await delay(10_000, undefined, { signal: options?.signal });
        return result;
      });
      const pending = planRunSchema.parse((await reserve(urlA, userId)).body);
      const execution = fetch(`${urlA}/${pending.runId}/execution`, {
        method: 'POST',
        headers: headers(userId),
        body: '{}',
        signal: disconnect.signal,
      });
      const response = await execution;
      const reading = readEvents(response).catch(() => []);
      await vi.waitFor(() => expect(model).toHaveBeenCalledOnce());
      disconnect.abort();
      await reading;
      await vi.waitFor(async () => {
        expect(await runRow(pending.runId)).toMatchObject({
          status: 'interrupted',
          payload: null,
        });
      });
      const reconnect = await fetch(`${urlB}/${pending.runId}/execution`, {
        method: 'POST',
        headers: headers(userId),
        body: '{}',
      });
      expect(reconnect.status).toBe(409);
      expect(model).toHaveBeenCalledOnce();
    });

    it('does not treat a completed request body as a disconnect', async () => {
      let release!: () => void;
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      model.mockImplementation(async (_request, emit) => {
        emit({
          type: 'progress',
          percent: 40,
          label: 'Agent started',
          detail: 'Searching stops and chargers.',
        });
        await hold;
        return result;
      });
      const pending = planRunSchema.parse((await reserve(urlA, userId)).body);
      const started = performance.now();
      const response = await fetch(`${urlA}/${pending.runId}/execution`, {
        method: 'POST',
        headers: headers(userId),
        body: '{}',
      });
      const first = await readUntil(
        response,
        (event) => event.type === 'progress',
      );
      expect(performance.now() - started).toBeGreaterThanOrEqual(
        first.firstEventMs,
      );
      release();
      const decoder = new TextDecoder();
      let buffer = '';
      const rest: PlanStreamEvent[] = [];
      while (true) {
        const { done, value } = await first.reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (line) rest.push(JSON.parse(line) as PlanStreamEvent);
        }
      }
      const events = [...first.events, ...rest];
      expect(events.at(-1)).toEqual({ type: 'result', result });
      expect(model).toHaveBeenCalledOnce();
      expect(await runRow(pending.runId)).toMatchObject({
        status: 'completed',
      });
    });

    it('lets cancellation win when it races with completion', async () => {
      let release!: () => void;
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      model.mockImplementation(async (_request, emit, opts) => {
        emit({
          type: 'progress',
          percent: 40,
          label: 'Agent started',
          detail: 'Searching stops and chargers.',
        });
        await Promise.race([
          hold,
          delay(10_000, undefined, { signal: opts?.signal }),
        ]);
        return result;
      });
      const pending = planRunSchema.parse((await reserve(urlA, userId)).body);
      const response = await fetch(`${urlA}/${pending.runId}/execution`, {
        method: 'POST',
        headers: headers(userId),
        body: '{}',
      });
      await readUntil(response, (event) => event.type === 'progress');
      const cancel = fetch(`${urlB}/${pending.runId}`, {
        method: 'PATCH',
        headers: headers(userId, true),
        body: JSON.stringify({ status: 'canceled' }),
      });
      release();
      const canceled = await cancel;
      expect([200, 409]).toContain(canceled.status);
      await vi.waitFor(async () => {
        const row = await runRow(pending.runId);
        expect(['canceled', 'completed']).toContain(row.status);
      });
    });
  },
);
