// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlanFlowStore } from '#/features/plan/store';
import type { PlanStreamEvent } from '#/shared/plan/contracts';
import { makePlanResult } from '#/shared/plan/testFactories';
import { usePlanCancel } from './usePlanCancel';
import { usePlanStreamSubscription } from './usePlanStreamSubscription';
import { usePlanSubmit } from './usePlanSubmit';

type StreamCallbacks = {
  onData: (envelope: { data: PlanStreamEvent }) => void;
  onComplete: () => void;
  onError: (error: Error) => void;
  onConnectionStateChange: (state: {
    state: 'connecting';
    error: Error;
  }) => void;
};

const { start, cancel, subscribe, unsubscribe } = vi.hoisted(() => ({
  start: vi.fn(),
  cancel: vi.fn(),
  subscribe:
    vi.fn<
      (
        input: { runId: string },
        callbacks: StreamCallbacks,
      ) => {
        unsubscribe: () => void;
      }
    >(),
  unsubscribe: vi.fn(),
}));

vi.mock('#/lib/trpc', () => ({
  trpcClient: {
    plan: {
      start: { mutate: start },
      cancel: { mutate: cancel },
      stream: { subscribe },
    },
  },
}));

const plan = makePlanResult();
const getState = usePlanFlowStore.getState;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function renderPlanRun() {
  return renderHook(
    () => {
      usePlanStreamSubscription();
      return { ...usePlanSubmit(), ...usePlanCancel() };
    },
    { wrapper: StrictMode },
  ).result;
}

function streamCallbacks() {
  const callbacks = subscribe.mock.lastCall?.[1];
  if (!callbacks) throw new Error('Expected an open plan subscription');
  return callbacks;
}

beforeEach(() => {
  getState().editPlan();
  start.mockReset().mockResolvedValue({ runId: 'run-1' });
  cancel.mockReset().mockResolvedValue(undefined);
  subscribe.mockReset().mockReturnValue({ unsubscribe });
  unsubscribe.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('planner request lifecycle', () => {
  it('reserves once, streams by run ID, and preserves a completed result', async () => {
    const reservation = deferred<{ runId: string }>();
    start.mockReturnValue(reservation.promise);
    const controls = renderPlanRun();

    act(() => {
      expect(controls.current.submit(plan.request)).toBe(true);
      expect(controls.current.submit(plan.request)).toBe(false);
    });
    expect(start).toHaveBeenCalledExactlyOnceWith(plan.request, {
      signal: expect.any(AbortSignal),
    });
    expect(subscribe).not.toHaveBeenCalled();

    await act(() => reservation.resolve({ runId: 'run-1' }));
    expect(subscribe).toHaveBeenCalledExactlyOnceWith(
      { runId: 'run-1' },
      expect.any(Object),
    );

    const stream = streamCallbacks();
    act(() => {
      stream.onData({ data: { type: 'result', result: plan } });
      stream.onComplete();
    });
    expect(getState()).toMatchObject({ status: 'ready', result: plan });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('cancels a reservation that arrives after the user clicks Cancel', async () => {
    const reservation = deferred<{ runId: string }>();
    const cancellation = deferred<void>();
    start.mockReturnValue(reservation.promise);
    cancel.mockReturnValue(cancellation.promise);
    const controls = renderPlanRun();

    act(() => {
      controls.current.submit(plan.request);
      controls.current.cancel();
      controls.current.cancel();
    });
    expect(getState().status).toBe('cancelling');
    expect(cancel).not.toHaveBeenCalled();

    await act(() => reservation.resolve({ runId: 'late-run' }));
    expect(cancel).toHaveBeenCalledExactlyOnceWith(
      { runId: 'late-run' },
      { signal: expect.any(AbortSignal) },
    );
    expect(subscribe).not.toHaveBeenCalled();
    expect(controls.current.submit(plan.request)).toBe(false);

    await act(() => cancellation.resolve(undefined));
    expect(getState()).toMatchObject({
      status: 'draft',
      lastPlanningError: null,
    });
  });

  it('discards late stream callbacks during cancellation and after a retry', async () => {
    start.mockResolvedValueOnce({ runId: 'old-run' });
    const cancellation = deferred<void>();
    cancel.mockReturnValue(cancellation.promise);
    const controls = renderPlanRun();
    await act(() => {
      controls.current.submit(plan.request);
    });
    const oldStream = streamCallbacks();

    act(() => {
      controls.current.cancel();
      oldStream.onData({ data: { type: 'result', result: plan } });
    });
    expect(cancel).toHaveBeenCalledExactlyOnceWith(
      { runId: 'old-run' },
      { signal: expect.any(AbortSignal) },
    );
    expect(getState()).toMatchObject({ status: 'cancelling', result: null });
    expect(unsubscribe).toHaveBeenCalledTimes(1);

    await act(() => cancellation.resolve(undefined));
    await act(() => {
      controls.current.submit(plan.request);
    });
    act(() => oldStream.onComplete());
    expect(getState().status).toBe('planning');
    expect(subscribe.mock.lastCall?.[0]).toEqual({ runId: 'run-1' });
  });

  it.each([
    [
      'completes without a result',
      (stream: StreamCallbacks) => stream.onComplete(),
    ],
    [
      'fails at the transport',
      (stream: StreamCallbacks) => stream.onError(new Error('provider detail')),
    ],
    [
      'loses the connection',
      (stream: StreamCallbacks) =>
        stream.onConnectionStateChange({
          state: 'connecting',
          error: new Error('connection lost'),
        }),
    ],
  ])('returns to draft when the stream %s', async (_label, interrupt) => {
    const controls = renderPlanRun();
    await act(() => {
      controls.current.submit(plan.request);
    });

    act(() => interrupt(streamCallbacks()));
    expect(getState()).toMatchObject({
      status: 'draft',
      lastPlanningError: 'The planning connection was interrupted. Try again.',
    });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('leaves planning if the transport never reports a terminal state', async () => {
    vi.useFakeTimers();
    const controls = renderPlanRun();
    await act(() => {
      controls.current.submit(plan.request);
    });

    await act(() => vi.advanceTimersByTimeAsync(105_000));
    expect(getState().status).toBe('draft');
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('returns to draft with safe copy when starting the plan fails', async () => {
    start.mockRejectedValue(new Error('database connection details'));
    const controls = renderPlanRun();

    await act(() => {
      controls.current.submit(plan.request);
    });

    expect(getState()).toMatchObject({
      status: 'draft',
      lastPlanningError: 'Could not start planning. Try again.',
    });
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('reports unconfirmed cancellation if the cancel request fails', async () => {
    cancel.mockRejectedValue(new Error('lost connection'));
    const controls = renderPlanRun();
    await act(() => {
      controls.current.submit(plan.request);
    });

    await act(() => controls.current.cancel());

    expect(getState()).toMatchObject({
      status: 'draft',
      lastPlanningError:
        'Could not confirm that planning stopped. Wait a moment and try again.',
    });
  });
});
