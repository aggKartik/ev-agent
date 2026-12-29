import { useCallback, useEffect } from 'react';
import {
  usePlanFlowStore,
  useStatus,
  useStreamingRunId,
} from '#/features/plan/store';
import { dispatchStreamEvent } from '#/features/plan/utils/dispatchStreamEvent';
import {
  cancelPlanRunRequest,
  executePlanRun,
  HttpError,
  reservePlanRun,
} from '#/lib/api';
import type { PlanRequest } from '#/shared/plan/contracts';
import { PLAN_CANCEL_FAILED_MESSAGE } from './planCancelMessage';

const STREAM_TIMEOUT_MS = 105_000;
const INTERRUPTED_MESSAGE =
  'The planning connection was interrupted. Try again.';

function planStartErrorMessage(error: unknown) {
  if (error instanceof HttpError) {
    switch (error.status) {
      case 409:
        return 'A trip is still planning. Wait a moment and try again.';
      case 429:
        return 'The planning limit has been reached. Try again later.';
      case 503:
        return 'Planning is temporarily unavailable. Try again later.';
      case 401:
        return 'Sign in again to plan your trip.';
      case 400:
      case 422:
        return 'Check your trip details and try again.';
      default:
        return 'Could not start planning. Try again.';
    }
  }
  return 'Could not start planning. Try again.';
}

async function cancelReservedRun(runId: string, attempt: symbol) {
  let error: string | undefined;
  try {
    await cancelPlanRunRequest(runId, AbortSignal.timeout(10_000));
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
  const status = useStatus();
  const submit = useCallback((request: PlanRequest) => {
    const attempt = usePlanFlowStore.getState().startPlanning(request);
    if (!attempt) return false;
    void reservePlan(request, attempt);
    return true;
  }, []);
  return {
    submit,
    isSubmitting: status === 'planning' || status === 'cancelling',
  };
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
