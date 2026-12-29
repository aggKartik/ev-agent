import { useCallback } from 'react';
import { usePlanFlowStore, useStatus } from '#/client/features/plan/store';
import type { PlanRequest } from '#/shared/plan/contracts';

export function usePlanSubmitControls(
  reserve: (request: PlanRequest, attempt: symbol) => Promise<void>,
) {
  const status = useStatus();
  const submit = useCallback(
    (request: PlanRequest) => {
      const attempt = usePlanFlowStore.getState().startPlanning(request);
      if (!attempt) return false;
      void reserve(request, attempt);
      return true;
    },
    [reserve],
  );
  return {
    submit,
    isSubmitting: status === 'planning' || status === 'cancelling',
  };
}
