import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import ItineraryStage from '#/client/features/plan/components/ItineraryStage';
import PlanPageShell from '#/client/features/plan/components/PlanPageShell';
import ReadyPlanForm from '#/client/features/plan/components/ReadyPlanForm';
import { usePersistVehicleOverridesRest } from '#/client/features/plan/hooks/usePersistVehicleOverridesRest';
import {
  usePlanStreamSubscriptionRest,
  usePlanSubmitRest,
} from '#/client/features/plan/hooks/usePlanRunRest';
import { getPlanningContext } from '#/client/lib/api';
import { queryKeys } from '#/client/lib/queryKeys';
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
