import { isTRPCClientError } from '@trpc/client';
import { useCallback } from 'react';
import { usePlanFlowStore, useStatus } from '#/features/plan/store';
import { trpcClient } from '#/lib/trpc';
import type { PlanRequest } from '#/shared/plan/contracts';
import { cancelPlanRun, PLAN_CANCEL_FAILED_MESSAGE } from './usePlanCancel';

function planStartErrorMessage(error: unknown) {
  const code = isTRPCClientError(error) ? error.data?.code : undefined;
  switch (code) {
    case 'CONFLICT':
      return 'A trip is still planning. Wait a moment and try again.';
    case 'TOO_MANY_REQUESTS':
      return 'The planning limit has been reached. Try again later.';
    case 'SERVICE_UNAVAILABLE':
      return 'Planning is temporarily unavailable. Try again later.';
    case 'UNAUTHORIZED':
      return 'Sign in again to plan your trip.';
    case 'BAD_REQUEST':
      return 'Check your trip details and try again.';
    default:
      return 'Could not start planning. Try again.';
  }
}

async function reservePlan(request: PlanRequest, attempt: symbol) {
  let reservation: { runId: string };
  try {
    reservation = await trpcClient.plan.start.mutate(request, {
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    const store = usePlanFlowStore.getState();
    if (store.activeRun?.attempt === attempt) {
      store.failPlanning(
        store.status === 'cancelling'
          ? PLAN_CANCEL_FAILED_MESSAGE
          : planStartErrorMessage(error),
      );
    }
    return;
  }

  const { runId } = reservation;
  if (!usePlanFlowStore.getState().activateRun(attempt, runId)) {
    await cancelPlanRun(runId, attempt);
  }
}

export function usePlanSubmit() {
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
