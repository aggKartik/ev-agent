import type { ComponentType } from 'react';
import { useCallback } from 'react';
import type { PlanFormProps } from '#/client/features/plan/components/PlanForm';
import PlanStage from '#/client/features/plan/components/PlanStage';
import { usePlanForm } from '#/client/features/plan/hooks/usePlanForm';
import type { PlanContextResponse, PlanRequest } from '#/shared/plan/contracts';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';

export default function ReadyPlanForm({
  context,
  persistOverrides,
  submitPlan,
  isSubmitting,
  Form,
  Log,
}: {
  context: PlanContextResponse<VehicleEnergyProfile | null>;
  persistOverrides: (request: PlanRequest) => void;
  submitPlan: (request: PlanRequest) => boolean;
  isSubmitting: boolean;
  Form?: ComponentType<PlanFormProps>;
  Log?: ComponentType<{ request: PlanRequest }>;
}) {
  const handleSubmit = useCallback(
    (request: PlanRequest) => {
      if (submitPlan(request)) persistOverrides(request);
    },
    [persistOverrides, submitPlan],
  );
  const form = usePlanForm({ context, onSubmit: handleSubmit });

  return (
    <PlanStage
      context={context}
      form={form}
      isSubmitting={isSubmitting}
      Form={Form}
      Log={Log}
    />
  );
}
