import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FinishPlanRunCommand } from '#/server/modules/plan-runs/commands/finish-plan-run.command';
import { PlanRunExecutor } from '#/server/modules/plan-runs/plan-run-executor.service';
import type { GetPlanRunStatusQuery } from '#/server/modules/plan-runs/queries/get-plan-run-status.query';
import { runPlanAgentWithProgress } from '#/server/modules/plan-runs/stream-progress';
import type { PlanStreamEvent } from '#/shared/plan/contracts';
import { makePlanResult } from '#test/support/testFactories';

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

vi.mock('#/server/modules/plan-runs/stream-progress', () => ({
  runPlanAgentWithProgress: vi.fn(),
}));

const identity = { userId: 1, runId: '11111111-1111-4111-8111-111111111111' };
const result = makePlanResult();
const finish = vi.fn();
const getStatus = vi.fn();
const runAgent = vi.mocked(runPlanAgentWithProgress);

function executor() {
  return new PlanRunExecutor(
    { execute: finish } as unknown as FinishPlanRunCommand,
    { execute: getStatus } as unknown as GetPlanRunStatusQuery,
  );
}

async function collect(
  stream: AsyncIterable<PlanStreamEvent>,
): Promise<PlanStreamEvent[]> {
  const events: PlanStreamEvent[] = [];
  for await (const event of stream) events.push(event);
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

describe('PlanRunExecutor', () => {
  beforeEach(() => {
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

  it('yields interrupted when the request signal is already aborted', async () => {
    const requestSignal = new AbortController();
    requestSignal.abort();
    finish.mockResolvedValue('interrupted');

    await expect(
      collect(
        executor().claimedEvents({
          ...identity,
          request: result.request,
          requestSignal: requestSignal.signal,
        }),
      ),
    ).resolves.toEqual([
      {
        type: 'error',
        message: 'Trip planning was interrupted. Start a new plan to retry.',
      },
    ]);
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('yields plain events without claiming the run again', async () => {
    finish.mockResolvedValue('completed');
    runAgent.mockResolvedValue(result);
    const events = await collect(
      executor().claimedEvents({ ...identity, request: result.request }),
    );
    expect(events.at(-1)).toEqual({ type: 'result', result });
  });

  it('streams preflight events and the completed result', async () => {
    finish.mockResolvedValue('completed');
    runAgent.mockImplementation(async ({ emitProgress, emitAgentEvent }) => {
      emitProgress(40, 'Agent started', 'Searching stops and chargers.');
      emitAgentEvent({ type: 'narration', message: 'Working' });
      emitAgentEvent({ type: 'result', result });
      emitAgentEvent({ type: 'error', message: 'ignored' });
      return result;
    });

    const events = await collect(
      executor().claimedEvents({ ...identity, request: result.request }),
    );

    expect(events[0]).toMatchObject({
      type: 'progress',
      label: 'Route preflight',
    });
    expect(events.at(-1)).toEqual({ type: 'result', result });
    expect(finish).toHaveBeenCalledWith({
      ...identity,
      outcome: 'completed',
    });
  });

  it('emits a canceled error after the cancellation poll stops the run', async () => {
    vi.useFakeTimers();
    finish.mockResolvedValue('canceled');
    getStatus.mockResolvedValue('canceling');
    runAgent.mockImplementation(({ signal }) => hangUntilAborted(signal));

    const eventsPromise = collect(
      executor().claimedEvents({ ...identity, request: result.request }),
    );
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(runAgent).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2_000);
    const events = await eventsPromise;

    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Trip planning was canceled.',
    });
    expect(finish).toHaveBeenCalledWith({
      ...identity,
      outcome: 'interrupted',
    });
  });

  it('emits a timeout error when execution exceeds the deadline', async () => {
    const originalTimeout = AbortSignal.timeout;
    const timer = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation((ms) => originalTimeout(ms === 90_000 ? 50 : ms));
    finish.mockResolvedValue('failed');
    runAgent.mockImplementation(() => new Promise(() => {}));

    const events = await collect(
      executor().claimedEvents({ ...identity, request: result.request }),
    );

    expect(timer).toHaveBeenCalledWith(90_000);
    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Trip planning timed out. Try again.',
    });
    expect(finish).toHaveBeenCalledWith({ ...identity, outcome: 'failed' });
  });

  it('emits a safe failure error when the agent throws', async () => {
    finish.mockResolvedValue('failed');
    const cause = Object.assign(new Error('private provider response'), {
      name: 'AI_APICallError',
      statusCode: 429,
      url: 'https://example.com/?key=secret',
    });
    runAgent.mockRejectedValue(new Error('private trip details', { cause }));

    const events = await collect(
      executor().claimedEvents({ ...identity, request: result.request }),
    );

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
    finish.mockResolvedValue('interrupted');
    runAgent.mockImplementation(({ signal }) => hangUntilAborted(signal));

    const eventsPromise = collect(
      executor().claimedEvents({
        ...identity,
        request: result.request,
        requestSignal: requestSignal.signal,
      }),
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
    expect(finish).toHaveBeenCalledWith({
      ...identity,
      outcome: 'interrupted',
    });
  });

  it('reports interrupted when a completed run cannot be persisted', async () => {
    finish.mockRejectedValue(new Error('status update failed'));
    runAgent.mockResolvedValue(result);

    const events = await collect(
      executor().claimedEvents({ ...identity, request: result.request }),
    );

    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Trip planning was interrupted. Start a new plan to retry.',
    });
  });
});
