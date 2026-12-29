/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  usePlanCancelRest,
  usePlanStreamSubscriptionRest,
  usePlanSubmitRest,
} from '#/client/features/plan/hooks/usePlanRunRest';
import { usePlanFlowStore } from '#/client/features/plan/store';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { jsonResponse } from '#test/support/queryHarness';
import { makePlanResult } from '#test/support/testFactories';

const runId = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  usePlanFlowStore.getState().editPlan();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubPlanFetch(
  handler: (path: string, init?: RequestInit) => Response | Promise<Response>,
) {
  vi.stubGlobal('fetch', vi.fn(handler));
}

async function cancelReservedRun() {
  const cancel = renderHook(() => usePlanCancelRest());
  act(() => {
    cancel.result.current.cancel();
  });
}

async function reserveActiveRun() {
  stubPlanFetch(async (path) => {
    if (path === '/api/plan-runs') {
      return jsonResponse(p1Fixtures.planRun(runId), 201);
    }
    return jsonResponse({}, 500);
  });
  const submit = renderHook(() => usePlanSubmitRest());
  act(() => {
    submit.result.current.submit(makePlanResult().request);
  });
  await waitFor(() => {
    expect(usePlanFlowStore.getState().activeRun?.runId).toBe(runId);
  });
  return submit;
}

describe('usePlanSubmitRest', () => {
  it('reserves a run and records a 409 start error', async () => {
    await reserveActiveRun();

    usePlanFlowStore.getState().editPlan();
    stubPlanFetch(async () =>
      jsonResponse(
        {
          type: 'https://ev-agent.com/problems/conflict',
          title: 'Conflict',
          status: 409,
          detail: 'busy',
          code: 'PLAN_IN_PROGRESS',
        },
        409,
      ),
    );

    const retry = renderHook(() => usePlanSubmitRest());
    act(() => {
      retry.result.current.submit(makePlanResult().request);
    });
    await waitFor(() => {
      expect(usePlanFlowStore.getState().lastPlanningError).toBe(
        'A trip is still planning. Wait a moment and try again.',
      );
    });
  });

  it('maps remaining start failures to driver-facing copy', async () => {
    const { result } = renderHook(() => usePlanSubmitRest());
    const cases: Array<[number, string]> = [
      [429, 'The planning limit has been reached. Try again later.'],
      [503, 'Planning is temporarily unavailable. Try again later.'],
      [401, 'Sign in again to plan your trip.'],
      [400, 'Check your trip details and try again.'],
      [418, 'Could not start planning. Try again.'],
    ];

    for (const [status, message] of cases) {
      usePlanFlowStore.getState().editPlan();
      stubPlanFetch(async () => jsonResponse({ detail: 'nope' }, status));
      act(() => {
        result.current.submit(makePlanResult().request);
      });
      await waitFor(() => {
        expect(usePlanFlowStore.getState().lastPlanningError).toBe(message);
      });
    }
  });
});

describe('usePlanCancelRest', () => {
  it('cancels a reserved run and returns to draft', async () => {
    await reserveActiveRun();
    stubPlanFetch(async (path, init) => {
      if (path === `/api/plan-runs/${runId}` && init?.method === 'PATCH') {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({}, 500);
    });

    await cancelReservedRun();
    await waitFor(() => {
      expect(usePlanFlowStore.getState().status).toBe('draft');
    });
  });

  it('waits for a 202 canceling run to become canceled', async () => {
    await reserveActiveRun();
    let reads = 0;
    stubPlanFetch(async (path, init) => {
      if (path === `/api/plan-runs/${runId}` && init?.method === 'PATCH') {
        return jsonResponse(
          { ...p1Fixtures.planRun(runId), status: 'canceling' },
          202,
        );
      }
      if (path === `/api/plan-runs/${runId}` && init?.method === 'GET') {
        reads += 1;
        return jsonResponse({
          ...p1Fixtures.planRun(runId),
          status: reads > 1 ? 'canceled' : 'canceling',
        });
      }
      return jsonResponse({}, 500);
    });

    await cancelReservedRun();
    await waitFor(() => {
      expect(usePlanFlowStore.getState().status).toBe('draft');
    });
    expect(reads).toBeGreaterThan(1);
  });

  it('keeps a cancel failure visible', async () => {
    await reserveActiveRun();
    stubPlanFetch(async (path, init) => {
      if (path === `/api/plan-runs/${runId}` && init?.method === 'PATCH') {
        return jsonResponse({ detail: 'no' }, 500);
      }
      return jsonResponse({}, 500);
    });

    await cancelReservedRun();
    await waitFor(() => {
      expect(usePlanFlowStore.getState().lastPlanningError).toBe(
        'Could not confirm that planning stopped. Wait a moment and try again.',
      );
    });
  });
});

describe('usePlanStreamSubscriptionRest', () => {
  it('subscribes once a run id is active', async () => {
    stubPlanFetch(async (path) => {
      if (path === `/api/plan-runs/${runId}/execution`) {
        return new Response('', {
          status: 200,
          headers: { 'content-type': 'application/x-ndjson' },
        });
      }
      return jsonResponse({}, 500);
    });
    const attempt = usePlanFlowStore
      .getState()
      .startPlanning(makePlanResult().request);
    usePlanFlowStore.getState().activateRun(attempt as symbol, runId);

    renderHook(() => usePlanStreamSubscriptionRest());
    await waitFor(() => {
      expect(usePlanFlowStore.getState().lastPlanningError).toBe(
        'The planning connection was interrupted. Try again.',
      );
    });
  });
});
