import type { Kysely } from 'kysely';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '#/server/common/database/types';
import {
  cancelPlanRun,
  stopWhenRunCanceled,
} from '#/server/modules/plan/runCancellation';
import { getPlanRunStatus } from '#/server/modules/plan/runStore';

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

vi.mock('#/server/modules/plan/runStore', () => ({
  getPlanRunStatus: vi.fn(),
}));

const { getStatusQuery, requestCancel } = vi.hoisted(() => ({
  getStatusQuery: vi.fn(),
  requestCancel: vi.fn(),
}));

vi.mock(
  '#/server/modules/plan-runs/queries/get-plan-run-status.query',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('#/server/modules/plan-runs/queries/get-plan-run-status.query')
      >();
    return {
      ...actual,
      GetPlanRunStatusQuery: class {
        execute = getStatusQuery;
      },
    };
  },
);

function cancellationDb() {
  const chain = {
    set: () => chain,
    where: () => chain,
    returning: () => chain,
    executeTakeFirst: requestCancel,
  };
  return {
    updateTable: () => chain,
  } as unknown as Kysely<Database>;
}

const db = cancellationDb();
const identity = { userId: 1, runId: '11111111-1111-4111-8111-111111111111' };
const getStatus = vi.mocked(getPlanRunStatus);

describe('stopWhenRunCanceled', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getStatus.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns immediately when the poll signal is already aborted', async () => {
    const signal = new AbortController();
    const stop = new AbortController();
    signal.abort();

    await stopWhenRunCanceled(db, identity, signal.signal, stop);

    expect(getStatus).not.toHaveBeenCalled();
    expect(stop.signal.aborted).toBe(false);
  });

  it('keeps polling while the run is still running', async () => {
    getStatus
      .mockResolvedValueOnce('running')
      .mockResolvedValueOnce('canceled');
    const signal = new AbortController();
    const stop = new AbortController();
    const done = stopWhenRunCanceled(db, identity, signal.signal, stop);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(stop.signal.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(2_000);
    await done;
    expect(stop.signal.aborted).toBe(true);
    expect(getStatus).toHaveBeenCalledTimes(2);
  });

  it('aborts upstream work when the run is no longer running', async () => {
    getStatus.mockResolvedValue('canceling');
    const signal = new AbortController();
    const stop = new AbortController();
    const done = stopWhenRunCanceled(db, identity, signal.signal, stop);

    await vi.advanceTimersByTimeAsync(2_000);
    await done;

    expect(stop.signal.aborted).toBe(true);
  });

  it('does not abort upstream work when the poll signal is canceled', async () => {
    getStatus.mockResolvedValue('running');
    const signal = new AbortController();
    const stop = new AbortController();
    const done = stopWhenRunCanceled(db, identity, signal.signal, stop);

    signal.abort();
    await done;

    expect(stop.signal.aborted).toBe(false);
  });

  it('aborts upstream work when cancellation status cannot be read', async () => {
    getStatus.mockRejectedValue(new Error('status lookup failed'));
    const signal = new AbortController();
    const stop = new AbortController();
    const done = stopWhenRunCanceled(db, identity, signal.signal, stop);

    await vi.advanceTimersByTimeAsync(2_000);
    await done;

    expect(stop.signal.aborted).toBe(true);
  });
});

describe('cancelPlanRun', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getStatusQuery.mockReset();
    requestCancel.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns as soon as a pending run is marked canceled', async () => {
    requestCancel.mockResolvedValue({ status: 'canceled' });

    await expect(cancelPlanRun(db, identity)).resolves.toBeUndefined();
    expect(getStatusQuery).not.toHaveBeenCalled();
  });

  it('waits until a running run acknowledges cancellation', async () => {
    requestCancel.mockResolvedValue({ status: 'canceling' });
    getStatusQuery
      .mockResolvedValueOnce('canceling')
      .mockResolvedValueOnce('canceled');
    const done = cancelPlanRun(db, identity);

    await vi.advanceTimersByTimeAsync(250);
    await vi.advanceTimersByTimeAsync(250);
    await expect(done).resolves.toBeUndefined();
    expect(getStatusQuery).toHaveBeenCalledTimes(2);
  });

  it('times out when cancellation stays unconfirmed', async () => {
    const timeout = new AbortController();
    const timer = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(timeout.signal);
    requestCancel.mockResolvedValue({ status: 'canceling' });
    getStatusQuery.mockResolvedValue('canceling');
    const done = cancelPlanRun(db, identity);
    const assertion = expect(done).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: 'Trip cancellation could not be confirmed. Try again.',
    });

    await Promise.resolve();
    timeout.abort();
    await assertion;
    expect(timer).toHaveBeenCalledWith(4_000);
  });

  it('times out when the request signal is already aborted', async () => {
    requestCancel.mockResolvedValue({ status: 'canceling' });
    const requestSignal = new AbortController();
    requestSignal.abort();

    await expect(
      cancelPlanRun(db, identity, requestSignal.signal),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: 'Trip cancellation could not be confirmed. Try again.',
    });
    expect(getStatusQuery).not.toHaveBeenCalled();
  });

  it('times out when the request signal aborts before confirmation', async () => {
    requestCancel.mockResolvedValue({ status: 'canceling' });
    getStatusQuery.mockResolvedValue('canceling');
    const requestSignal = new AbortController();
    const done = cancelPlanRun(db, identity, requestSignal.signal);
    const assertion = expect(done).rejects.toMatchObject({
      code: 'TIMEOUT',
    });

    requestSignal.abort();
    await assertion;
  });
});
