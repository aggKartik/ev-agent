import { useCallback, useEffect } from 'react';
import { dispatchStreamEvent } from '#/client/features/plan/helpers/dispatchStreamEvent';
import { PLAN_CANCEL_FAILED_MESSAGE } from '#/client/features/plan/helpers/planCancelMessage';
import {
  usePlanFlowStore,
  useStatus,
  useStreamingRunId,
} from '#/client/features/plan/store';
import {
  cancelPlanRunRequest,
  executePlanRun,
  getPlanRun,
  HttpError,
  reservePlanRun,
} from '#/client/lib/api';
import type { PlanRequest } from '#/shared/plan/contracts';
import { usePlanSubmitControls } from './planSubmitControls';

const STREAM_TIMEOUT_MS = 105_000;
const INTERRUPTED_MESSAGE =
  'The planning connection was interrupted. Try again.';

const PLAN_START_ERRORS: Record<number, string> = {
  409: 'A trip is still planning. Wait a moment and try again.',
  429: 'The planning limit has been reached. Try again later.',
  503: 'Planning is temporarily unavailable. Try again later.',
  401: 'Sign in again to plan your trip.',
  400: 'Check your trip details and try again.',
  422: 'Check your trip details and try again.',
};

function planStartErrorMessage(error: unknown) {
  if (error instanceof HttpError) {
    return (
      PLAN_START_ERRORS[error.status] ?? 'Could not start planning. Try again.'
    );
  }
  return 'Could not start planning. Try again.';
}

async function waitForCanceledRun(runId: string, signal: AbortSignal) {
  let run = await getPlanRun(runId, signal);
  while (run.status === 'canceling') {
    if (signal.aborted) throw new Error('cancel wait aborted');
    await new Promise((resolve) => setTimeout(resolve, 250));
    run = await getPlanRun(runId, signal);
  }
  if (run.status !== 'canceled') throw new Error('cancel unconfirmed');
}

async function cancelReservedRun(runId: string, attempt: symbol) {
  let error: string | undefined;
  const signal = AbortSignal.timeout(10_000);
  try {
    const canceled = await cancelPlanRunRequest(runId, signal);
    if (canceled?.status === 'canceling') {
      await waitForCanceledRun(runId, signal);
    } else if (canceled && canceled.status !== 'canceled') {
      throw new Error('cancel unconfirmed');
    }
  } catch {
    error = PLAN_CANCEL_FAILED_MESSAGE;
  }
  const store = usePlanFlowStore.getState();
  if (store.status !== 'cancelling' || store.activeRun?.attempt !== attempt) {
    return;
  }
  if (error) store.failPlanning(error);
  else store.editPlan();
}

async function reservePlan(request: PlanRequest, attempt: symbol) {
  try {
    const reservation = await reservePlanRun(
      request,
      AbortSignal.timeout(30_000),
    );
    if (!usePlanFlowStore.getState().activateRun(attempt, reservation.runId)) {
      await cancelReservedRun(reservation.runId, attempt);
    }
  } catch (error) {
    const store = usePlanFlowStore.getState();
    if (store.activeRun?.attempt === attempt) {
      store.failPlanning(
        store.status === 'cancelling'
          ? PLAN_CANCEL_FAILED_MESSAGE
          : planStartErrorMessage(error),
      );
    }
  }
}

export function usePlanSubmitRest() {
  return usePlanSubmitControls(reservePlan);
}

export function usePlanCancelRest() {
  const status = useStatus();
  const cancel = useCallback(() => {
    const run = usePlanFlowStore.getState().startCancelling();
    if (run?.runId) void cancelReservedRun(run.runId, run.attempt);
  }, []);
  return { cancel, isCancelling: status === 'cancelling' };
}

function subscribeToPlanRest(runId: string) {
  let disposed = false;
  const controller = new AbortController();

  const isCurrent = () => {
    const { status, activeRun } = usePlanFlowStore.getState();
    return !disposed && status === 'planning' && activeRun?.runId === runId;
  };
  const interrupted = () => {
    if (isCurrent()) {
      usePlanFlowStore.getState().failPlanning(INTERRUPTED_MESSAGE);
    }
  };
  const deadline = setTimeout(() => {
    controller.abort();
    interrupted();
  }, STREAM_TIMEOUT_MS);

  queueMicrotask(() => {
    if (!isCurrent()) return;
    void executePlanRun(
      runId,
      (event) => {
        if (isCurrent()) dispatchStreamEvent(event);
      },
      controller.signal,
    )
      .then(() => {
        if (isCurrent() && usePlanFlowStore.getState().status === 'planning') {
          interrupted();
        }
      })
      .catch(() => interrupted());
  });

  return () => {
    disposed = true;
    clearTimeout(deadline);
    controller.abort();
  };
}

export function usePlanStreamSubscriptionRest() {
  const runId = useStreamingRunId();
  useEffect(() => {
    if (runId) return subscribeToPlanRest(runId);
  }, [runId]);
}
