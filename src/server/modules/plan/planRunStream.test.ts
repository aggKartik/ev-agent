import { isTrackedEnvelope } from '@trpc/server';
import type { Kysely } from 'kysely';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '#/server/platform/db/types';
import type { PlanStreamEvent } from '#/shared/plan/contracts';
import { makePlanResult } from '#/shared/plan/testFactories';
import { claimedPlanRunEvents, planRunStream } from './planRunStream';
import { claimPlanRun, finishPlanRun, getPlanRunStatus } from './runStore';
import { runPlanAgentWithProgress } from './streamProgress';

vi.mock('node:timers/promises', () => ({
  setTimeout: (
    ms: number,
    value?: unknown,
    options?: { signal?: AbortSignal },
  ) =>
    new Promise((resolve, reject) => {
      const signal = options?.signal;
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      const timer = setTimeout(() => resolve(value), ms);
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason);
        },
        { once: true },
      );
    }),
}));

vi.mock('./runStore', () => ({
  claimPlanRun: vi.fn(),
  finishPlanRun: vi.fn(),
  getPlanRunStatus: vi.fn(),
  PLAN_RUN_TIMEOUT_MS: 90_000,
}));

vi.mock('./streamProgress', () => ({
  runPlanAgentWithProgress: vi.fn(),
}));

const db = {} as Kysely<Database>;
const identity = { userId: 1, runId: '11111111-1111-4111-8111-111111111111' };
const result = makePlanResult();
const claim = vi.mocked(claimPlanRun);
const finish = vi.mocked(finishPlanRun);
const getStatus = vi.mocked(getPlanRunStatus);
const runAgent = vi.mocked(runPlanAgentWithProgress);

async function collect(stream: AsyncIterable<unknown>) {
  const events: PlanStreamEvent[] = [];
  for await (const entry of stream) {
    if (!isTrackedEnvelope<PlanStreamEvent>(entry)) {
      throw new Error('Expected a tracked planner event');
    }
    events.push(entry[1]);
  }
  return events;
}

function hangUntilAborted(signal: AbortSignal) {
  return new Promise<never>((_, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    signal.addEventListener('abort', () => reject(signal.reason), {
      once: true,
    });
  });
}

describe('planRunStream', () => {
  beforeEach(() => {
    claim.mockReset();
    finish.mockReset();
    getStatus.mockReset();
    runAgent.mockReset();
    getStatus.mockResolvedValue('running');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('yields nothing when the request signal is already aborted', async () => {
    const requestSignal = new AbortController();
    requestSignal.abort();

    await expect(
      collect(planRunStream(db, identity, requestSignal.signal)),
    ).resolves.toEqual([]);
    expect(claim).not.toHaveBeenCalled();
  });

  it('yields interrupted when the run cannot be claimed', async () => {
    claim.mockResolvedValue(null);

    await expect(collect(planRunStream(db, identity))).resolves.toEqual([
      {
        type: 'error',
        message: 'Trip planning was interrupted. Start a new plan to retry.',
      },
    ]);
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('yields interrupted when claiming the run throws', async () => {
    claim.mockRejectedValue(new Error('claim failed'));

    await expect(collect(planRunStream(db, identity))).resolves.toEqual([
      {
        type: 'error',
        message: 'Trip planning was interrupted. Start a new plan to retry.',
      },
    ]);
  });

  it('streams preflight events and the completed result', async () => {
    claim.mockResolvedValue(result.request);
    finish.mockResolvedValue('completed');
    runAgent.mockImplementation(async ({ emitProgress, emitAgentEvent }) => {
      emitProgress(40, 'Agent started', 'Searching stops and chargers.');
      emitAgentEvent({ type: 'narration', message: 'Working' });
      emitAgentEvent({ type: 'result', result });
      emitAgentEvent({ type: 'error', message: 'ignored' });
      return result;
    });

    const events = await collect(planRunStream(db, identity));

    expect(events[0]).toMatchObject({
      type: 'progress',
      label: 'Route preflight',
    });
    expect(events.at(-1)).toEqual({ type: 'result', result });
    expect(finish).toHaveBeenCalledWith(db, identity, 'completed');
  });

  it('emits a canceled error after the cancellation poll stops the run', async () => {
    vi.useFakeTimers();
    claim.mockResolvedValue(result.request);
    finish.mockResolvedValue('canceled');
    getStatus.mockResolvedValue('canceling');
    runAgent.mockImplementation(({ signal }) => hangUntilAborted(signal));

    const eventsPromise = collect(planRunStream(db, identity));
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(runAgent).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2_000);
    const events = await eventsPromise;

    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Trip planning was canceled.',
    });
    expect(finish).toHaveBeenCalledWith(db, identity, 'interrupted');
  });

  it('emits a timeout error when execution exceeds the deadline', async () => {
    const originalTimeout = AbortSignal.timeout;
    const timer = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation((ms) => originalTimeout(ms === 90_000 ? 50 : ms));
    claim.mockResolvedValue(result.request);
    finish.mockResolvedValue('failed');
    runAgent.mockImplementation(() => new Promise(() => {}));

    const events = await collect(planRunStream(db, identity));

    expect(timer).toHaveBeenCalledWith(90_000);
    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Trip planning timed out. Try again.',
    });
    expect(finish).toHaveBeenCalledWith(db, identity, 'failed');
  });

  it('emits a safe failure error when the agent throws', async () => {
    claim.mockResolvedValue(result.request);
    finish.mockResolvedValue('failed');
    const cause = Object.assign(new Error('private provider response'), {
      name: 'AI_APICallError',
      statusCode: 429,
      url: 'https://example.com/?key=secret',
    });
    runAgent.mockRejectedValue(new Error('private trip details', { cause }));

    const events = await collect(planRunStream(db, identity));

    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Trip planning failed. Try again.',
    });
    expect(console.error).toHaveBeenCalledWith(
      JSON.stringify({
        component: 'planner',
        runId: identity.runId,
        stage: 'execution',
        outcome: 'failed',
        errorTypes: ['Error', 'AI_APICallError'],
        httpStatus: 429,
      }),
    );
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(
      /private|secret/,
    );
  });

  it('interrupts the stream when the request signal aborts', async () => {
    const requestSignal = new AbortController();
    claim.mockResolvedValue(result.request);
    finish.mockResolvedValue('interrupted');
    runAgent.mockImplementation(({ signal }) => hangUntilAborted(signal));

    const eventsPromise = collect(
      planRunStream(db, identity, requestSignal.signal),
    );
    await vi.waitFor(() => {
      expect(runAgent).toHaveBeenCalledOnce();
    });
    requestSignal.abort();
    const events = await eventsPromise;

    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Trip planning was interrupted. Start a new plan to retry.',
    });
    expect(finish).toHaveBeenCalledWith(db, identity, 'interrupted');
  });

  it('reports interrupted when a completed run cannot be persisted', async () => {
    claim.mockResolvedValue(result.request);
    finish.mockRejectedValue(new Error('status update failed'));
    runAgent.mockResolvedValue(result);

    const events = await collect(planRunStream(db, identity));

    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Trip planning was interrupted. Start a new plan to retry.',
    });
  });
});

describe('claimedPlanRunEvents', () => {
  beforeEach(() => {
    claim.mockReset();
    finish.mockReset();
    getStatus.mockReset();
    runAgent.mockReset();
    getStatus.mockResolvedValue('running');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('yields plain events without claiming the run again', async () => {
    finish.mockResolvedValue('completed');
    runAgent.mockResolvedValue(result);
    const events: PlanStreamEvent[] = [];
    for await (const event of claimedPlanRunEvents(
      db,
      identity,
      result.request,
    )) {
      events.push(event);
    }
    expect(claim).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ type: 'result', result });
  });
});
