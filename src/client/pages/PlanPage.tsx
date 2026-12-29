import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { Box } from 'styled-system/jsx';
import AppShell from '#/components/layout/AppShell';
import ItineraryStage from '#/features/plan/components/ItineraryStage';
import PlanStage from '#/features/plan/components/PlanStage';
import { usePersistVehicleOverridesRest } from '#/features/plan/hooks/usePersistVehicleOverridesRest';
import { usePlanForm } from '#/features/plan/hooks/usePlanForm';
import {
  usePlanStreamSubscriptionRest,
  usePlanSubmitRest,
} from '#/features/plan/hooks/usePlanRunRest';
import { useStatus } from '#/features/plan/store';
import { getPlanningContext } from '#/lib/api';
import { queryKeys } from '#/lib/queryKeys';
import type { PlanContextResponse } from '#/shared/plan/contracts';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';
import { css, cx } from '#/styled-system/css';
import CandidateHeader from '../CandidateHeader';

const stageClass = css({
  maxWidth: 'none',
  alignItems: 'stretch',
  gap: '0',
  px: '0',
});

const itineraryStageClass = css({
  maxWidth: 'none',
  height: 'full',
});

export function PlanPage() {
  const { userId } = useAuth();
  const contextQuery = useQuery({
    queryKey: queryKeys.planningContext(userId ?? 'anonymous'),
    queryFn: ({ signal }) => getPlanningContext(signal),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
  });
  const status = useStatus();

  usePlanStreamSubscriptionRest();

  const sessionLabel =
    status === 'ready'
      ? 'TRIP · READY'
      : status === 'draft'
        ? 'TRIP · NEW'
        : 'TRIP · PLANNING';

  return (
    <AppShell
      header={
        <CandidateHeader
          sessionLabel={sessionLabel}
          buildLabel="v1.0 BETA"
          showMeta
        />
      }
      background="horizon-only"
      stageTopAlign
    >
      <Box
        className={cx(
          stageClass,
          status === 'ready' ? itineraryStageClass : undefined,
        )}
      >
        {status === 'ready' ? (
          <ItineraryStage />
        ) : contextQuery.data ? (
          <ReadyPlanStage
            context={contextQuery.data}
            userId={userId ?? 'anonymous'}
          />
        ) : (
          <Box
            display="grid"
            placeItems="center"
            minHeight="60vh"
            color="cream.600"
            textStyle="caption"
          >
            Loading your vehicle profile…
          </Box>
        )}
      </Box>
    </AppShell>
  );
}

function ReadyPlanStage({
  context,
  userId,
}: {
  context: PlanContextResponse<VehicleEnergyProfile | null>;
  userId: string;
}) {
  const persistOverrides = usePersistVehicleOverridesRest(
    userId,
    context.vehicleProfile,
  );
  const { submit: submitPlan, isSubmitting } = usePlanSubmitRest();
  const handleSubmit = useCallback(
    (request: Parameters<typeof submitPlan>[0]) => {
      if (submitPlan(request)) persistOverrides(request);
    },
    [persistOverrides, submitPlan],
  );
  const form = usePlanForm({ context, onSubmit: handleSubmit });

  return (
    <PlanStage context={context} form={form} isSubmitting={isSubmitting} />
  );
}
