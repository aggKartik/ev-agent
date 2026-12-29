import { useCallback } from 'react';
import { PLAN_CANCEL_FAILED_MESSAGE } from '#/features/plan/hooks/planCancelMessage';
import { usePlanFlowStore, useStatus } from '#/features/plan/store';
import { trpcClient } from '#/lib/trpc';

export { PLAN_CANCEL_FAILED_MESSAGE };

export async function cancelPlanRun(runId: string, attempt: symbol) {
  let error: string | undefined;
  try {
    await trpcClient.plan.cancel.mutate(
      { runId },
      { signal: AbortSignal.timeout(10_000) },
    );
  } catch {
    error = PLAN_CANCEL_FAILED_MESSAGE;
  }

  const store = usePlanFlowStore.getState();
  if (store.status !== 'cancelling' || store.activeRun?.attempt !== attempt) {
    return;
  }
  if (error) {
    store.failPlanning(error);
  } else {
    store.editPlan();
  }
}

export function usePlanCancel() {
  const status = useStatus();
  const cancel = useCallback(() => {
    const run = usePlanFlowStore.getState().startCancelling();
    if (run?.runId) void cancelPlanRun(run.runId, run.attempt);
  }, []);

  return { cancel, isCancelling: status === 'cancelling' };
}
