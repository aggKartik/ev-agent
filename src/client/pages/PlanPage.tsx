import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import ItineraryStage from '#/features/plan/components/ItineraryStage';
import PlanPageShell from '#/features/plan/components/PlanPageShell';
import ReadyPlanForm from '#/features/plan/components/ReadyPlanForm';
import { usePersistVehicleOverridesRest } from '#/features/plan/hooks/usePersistVehicleOverridesRest';
import {
  usePlanStreamSubscriptionRest,
  usePlanSubmitRest,
} from '#/features/plan/hooks/usePlanRunRest';
import { getPlanningContext } from '#/lib/api';
import { queryKeys } from '#/lib/queryKeys';
import type { PlanContextResponse } from '#/shared/plan/contracts';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';
import CandidateHeader from '../CandidateHeader';

export function PlanPage() {
  const { userId } = useAuth();
  const contextQuery = useQuery({
    queryKey: queryKeys.planningContext(userId ?? 'anonymous'),
    queryFn: ({ signal }) => getPlanningContext(signal),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
  });
  usePlanStreamSubscriptionRest();

  return (
    <PlanPageShell
      header={(sessionLabel) => (
        <CandidateHeader
          sessionLabel={sessionLabel}
          buildLabel="v1.0 BETA"
          showMeta
        />
      )}
      itinerary={<ItineraryStage />}
      ready={
        contextQuery.data ? (
          <ReadyPlanStage
            context={contextQuery.data}
            userId={userId ?? 'anonymous'}
          />
        ) : null
      }
    />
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
  const planSubmit = usePlanSubmitRest();
  return (
    <ReadyPlanForm
      context={context}
      persistOverrides={persistOverrides}
      submitPlan={planSubmit.submit}
      isSubmitting={planSubmit.isSubmitting}
    />
  );
}
