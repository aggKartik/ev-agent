import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { isTrackedEnvelope } from '@trpc/server';
import { type Kysely, sql } from 'kysely';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { env } from '#/lib/env';
import { runPlanAgent } from '#/server/capabilities/ai/orchestration/planAgent';
import { computeEvRoute } from '#/server/capabilities/evRouting/domain/computeEvRoute';
import { createDb } from '#/server/platform/db/createDb';
import { up as createUsers } from '#/server/platform/db/migrations/001_initial_tables';
import { up as addClerkIds } from '#/server/platform/db/migrations/003_users_clerk_id';
import { up as createPlanRuns } from '#/server/platform/db/migrations/006_plan_runs';
import type { Database } from '#/server/platform/db/types';
import type { PlanStreamEvent } from '#/shared/plan/contracts';
import { makePlanResult } from '#/shared/plan/testFactories';
import { planRouter } from './router';
import { claimPlanRun, finishPlanRun, reservePlanRun } from './runStore';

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

function caller(
  db: Kysely<Database>,
  userId: number | null,
  signal?: AbortSignal,
) {
  return planRouter.createCaller(
    {
      clerkUserId: userId ? `clerk_${userId}` : null,
      db,
      getUserId: async () => userId,
      headers: new Headers(),
      userId: null,
    },
    { signal },
  );
}

async function collect(
  callerInstance: ReturnType<typeof caller>,
  options: { runId: string },
) {
  const events: PlanStreamEvent[] = [];
  for await (const entry of await callerInstance.stream(options)) {
    if (!isTrackedEnvelope<PlanStreamEvent>(entry)) {
      throw new Error('Expected a tracked planner event');
    }
    events.push(entry[1]);
  }
  return events;
}

describe.skipIf(!databaseUrl)(
  'planner runs across PostgreSQL connections',
  () => {
    let admin: Kysely<Database>;
    let dbA: Kysely<Database>;
    let dbB: Kysely<Database>;
    let userId: number;
    let otherUserId: number;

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
    });

    beforeEach(async () => {
      await dbA.deleteFrom('planRuns').execute();
      prefetch.mockReset();
      prefetch.mockRejectedValue(new Error('Simulated unavailable prefetch'));
      model.mockReset();
      model.mockResolvedValue(result);
    });

    afterAll(async () => {
      await Promise.all([dbA?.destroy(), dbB?.destroy()]);
      if (!admin) return;
      try {
        await admin.schema.dropSchema(schema).ifExists().cascade().execute();
      } finally {
        await admin.destroy();
      }
    });

    async function runRow(runId: string) {
      return dbA
        .selectFrom('planRuns')
        .selectAll()
        .where('id', '=', runId)
        .executeTakeFirstOrThrow();
    }

    it('reserves and consumes only once across independent pools', async () => {
      const a = caller(dbA, userId);
      const b = caller(dbB, userId);
      const starts = await Promise.allSettled([a.start(input), b.start(input)]);
      const reservation = starts.find((start) => start.status === 'fulfilled');
      const conflict = starts.find((start) => start.status === 'rejected');
      expect(conflict?.reason).toMatchObject({ code: 'CONFLICT' });
      expect(reservation?.value).toEqual({ runId: expect.any(String) });
      if (!reservation) throw new Error('Expected one reserved run');

      const { runId } = reservation.value;
      expect(await runRow(runId)).toMatchObject({
        status: 'pending',
        payload: input,
      });

      const events = (
        await Promise.all([collect(a, { runId }), collect(b, { runId })])
      ).flat();
      expect(events.filter((event) => event.type === 'result')).toEqual([
        { type: 'result', result },
      ]);
      expect(events.filter((event) => event.type === 'error')).toEqual([
        {
          type: 'error',
          message: 'Trip planning was interrupted. Start a new plan to retry.',
        },
      ]);
      expect(model).toHaveBeenCalledTimes(1);
      expect(await runRow(runId)).toMatchObject({
        status: 'completed',
        payload: null,
      });
    });

    it('keeps another user from claiming or canceling the run', async () => {
      const owner = caller(dbA, userId);
      const stranger = caller(dbB, otherUserId);
      const options = await owner.start(input);
      await expect(caller(dbB, null).start(input)).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      });
      await expect(caller(dbB, null).stream(options)).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      });
      await expect(caller(dbB, null).cancel(options)).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      });
      expect(await collect(stranger, options)).toEqual([
        { type: 'error', message: expect.any(String) },
      ]);
      await stranger.cancel(options);
      expect(await runRow(options.runId)).toMatchObject({
        status: 'pending',
        payload: input,
      });
      expect(model).not.toHaveBeenCalled();
      await owner.cancel(options);
      expect(await runRow(options.runId)).toMatchObject({
        status: 'canceled',
        payload: null,
      });
    });

    it('expires stale claims and protects the replacement from late cleanup', async () => {
      const a = caller(dbA, userId);
      const b = caller(dbB, userId);
      const stale = await a.start(input);
      const stalePending = await caller(dbB, otherUserId).start(input);
      await claimPlanRun(dbA, { ...stale, userId });
      await dbA
        .updateTable('planRuns')
        .set({
          leaseExpiresAt: sql<Date>`clock_timestamp() - interval '1 second'`,
        })
        .where('id', 'in', [stale.runId, stalePending.runId])
        .execute();
      const replacement = await b.start(input);
      await claimPlanRun(dbB, { ...replacement, userId });
      await finishPlanRun(dbA, { ...stale, userId }, 'completed');
      expect(await runRow(stale.runId)).toMatchObject({
        status: 'expired',
        payload: null,
      });
      expect(await runRow(stalePending.runId)).toMatchObject({
        status: 'expired',
        payload: null,
      });
      expect(await runRow(replacement.runId)).toMatchObject({
        status: 'running',
        payload: null,
      });
      expect(await collect(a, stale)).toEqual([
        { type: 'error', message: expect.any(String) },
      ]);
      expect(model).not.toHaveBeenCalled();
    });

    it('limits each user to five starts in the last minute', async () => {
      const a = caller(dbA, userId);
      const b = caller(dbB, userId);
      for (let index = 0; index < 5; index++) {
        await b.cancel(await a.start(input));
      }
      await expect(b.start(input)).rejects.toMatchObject({
        code: 'TOO_MANY_REQUESTS',
      });
      await dbA
        .updateTable('planRuns')
        .set({
          createdAt: sql<Date>`clock_timestamp() - interval '61 seconds'`,
        })
        .execute();
      await expect(a.start(input)).resolves.toEqual({
        runId: expect.any(String),
      });
    });

    it('serializes the daily budget across different users', async () => {
      const attempts = await Promise.allSettled([
        reservePlanRun(dbA, userId, input, 1),
        reservePlanRun(dbB, otherUserId, input, 1),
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
      const a = caller(dbA, userId);
      const pending = await a.start(input);
      const previous = env.PLANNER_ENABLED;
      env.PLANNER_ENABLED = false;
      try {
        await expect(a.start(input)).rejects.toMatchObject({
          code: 'SERVICE_UNAVAILABLE',
        });
        await expect(a.stream(pending)).rejects.toMatchObject({
          code: 'SERVICE_UNAVAILABLE',
        });
        await a.cancel(pending);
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
      const waitForCancel = async (signal: AbortSignal | undefined) => {
        try {
          await delay(10_000, undefined, { signal });
          throw new Error('Expected the upstream call to abort');
        } finally {
          if (signal?.aborted) abortObserved();
        }
      };
      if (phase === 'prefetch') {
        prefetch.mockImplementation((_request, signal) =>
          waitForCancel(signal),
        );
      } else {
        model.mockImplementation((_request, _emit, opts) =>
          waitForCancel(opts?.signal),
        );
      }

      const a = caller(dbA, userId);
      const b = caller(dbB, userId);
      const options = await a.start(input);
      const events = collect(a, options);
      await vi.waitFor(() => {
        expect(phase === 'prefetch' ? prefetch : model).toHaveBeenCalledOnce();
      });
      const beforeCancel = performance.now();
      await b.cancel(options);
      expect(performance.now() - beforeCancel).toBeLessThan(5000);
      expect(abortObserved).toHaveBeenCalledOnce();
      expect((await events).at(-1)).toEqual({
        type: 'error',
        message: 'Trip planning was canceled.',
      });
      expect(await runRow(options.runId)).toMatchObject({
        status: 'canceled',
        payload: null,
      });
      if (phase === 'prefetch') expect(model).not.toHaveBeenCalled();
      await expect(b.start(input)).resolves.toEqual({
        runId: expect.any(String),
      });
    });

    it('finishes on timeout even when execution has not settled', async () => {
      const originalTimeout = AbortSignal.timeout;
      const timer = vi
        .spyOn(AbortSignal, 'timeout')
        .mockImplementation((ms) => originalTimeout(ms === 90_000 ? 100 : ms));
      model.mockImplementation(() => new Promise(() => {}));
      try {
        const a = caller(dbA, userId);
        const options = await a.start(input);
        const events = await collect(a, options);
        expect(timer).toHaveBeenCalledWith(90_000);
        expect(events.at(-1)).toEqual({
          type: 'error',
          message: 'Trip planning timed out. Try again.',
        });
        expect(await runRow(options.runId)).toMatchObject({
          status: 'failed',
          payload: null,
        });
        await expect(a.start(input)).resolves.toEqual({
          runId: expect.any(String),
        });
      } finally {
        timer.mockRestore();
      }
    });

    it('reports that cancellation is unconfirmed if the worker cannot acknowledge it', async () => {
      const originalTimeout = AbortSignal.timeout;
      const timer = vi
        .spyOn(AbortSignal, 'timeout')
        .mockImplementation((ms) => originalTimeout(ms === 4_000 ? 100 : ms));
      try {
        const a = caller(dbA, userId);
        const b = caller(dbB, userId);
        const options = await a.start(input);
        await claimPlanRun(dbA, { ...options, userId });
        await expect(b.cancel(options)).rejects.toMatchObject({
          code: 'TIMEOUT',
          message: 'Trip cancellation could not be confirmed. Try again.',
        });
        expect(await runRow(options.runId)).toMatchObject({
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
      const a = caller(dbA, userId);
      const options = await a.start(input);
      const events = await collect(a, options);
      expect(events.at(-1)).toEqual({
        type: 'error',
        message: 'Trip planning failed. Try again.',
      });
      expect(await runRow(options.runId)).toMatchObject({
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
      const a = caller(dbA, userId, disconnect.signal);
      const b = caller(dbB, userId);
      const options = await a.start(input);
      const events = collect(a, options);
      await vi.waitFor(() => expect(model).toHaveBeenCalledOnce());
      disconnect.abort();
      const interrupted = {
        type: 'error',
        message: 'Trip planning was interrupted. Start a new plan to retry.',
      };
      expect((await events).at(-1)).toEqual(interrupted);
      expect(await runRow(options.runId)).toMatchObject({
        status: 'interrupted',
        payload: null,
      });
      expect(await collect(b, options)).toEqual([interrupted]);
      expect(model).toHaveBeenCalledOnce();
    });
  },
);
