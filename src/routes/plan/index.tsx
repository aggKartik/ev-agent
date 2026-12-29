import { createFileRoute } from '@tanstack/react-router';
import Header from '#/components/layout/Header';
import ItineraryStageStart from '#/features/plan/components/ItineraryStageStart';
import PlanFormStart from '#/features/plan/components/PlanFormStart';
import PlanningLogStart from '#/features/plan/components/PlanningLogStart';
import PlanPageShell from '#/features/plan/components/PlanPageShell';
import ReadyPlanForm from '#/features/plan/components/ReadyPlanForm';
import { usePersistVehicleOverrides } from '#/features/plan/hooks/usePersistVehicleOverrides';
import { usePlanStreamSubscription } from '#/features/plan/hooks/usePlanStreamSubscription';
import { usePlanSubmit } from '#/features/plan/hooks/usePlanSubmit';
import { trpc } from '#/lib/trpc';
import type { PlanContextResponse } from '#/shared/plan/contracts';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';

export const Route = createFileRoute('/plan/')({
  component: PlanRoute,
});

function PlanRoute() {
  // No `initialData` here on purpose: we need the resolved Energy Profile
  // before the plan form mounts, otherwise the form initializes with
  // PLAN_DEFAULT_* and never re-hydrates (TanStack Form ignores
  // `defaultValues` after mount).
  const contextQuery = trpc.plan.context.useQuery(undefined, {
    staleTime: 5 * 60_000,
  });
  usePlanStreamSubscription();

  return (
    <PlanPageShell
      header={(sessionLabel) => (
        <Header sessionLabel={sessionLabel} buildLabel="v1.0 BETA" showMeta />
      )}
      itinerary={<ItineraryStageStart />}
      ready={
        contextQuery.data ? (
          <ReadyPlanStage context={contextQuery.data} />
        ) : null
      }
    />
  );
}

/**
 * Mounted only once `plan.context` resolves so the form initializes with
 * the Driver's real **Vehicle Energy Profile**, not platform defaults.
 */
function ReadyPlanStage({
  context,
}: {
  context: PlanContextResponse<VehicleEnergyProfile | null>;
}) {
  const persistOverrides = usePersistVehicleOverrides(context.vehicleProfile);
  const { submit: submitPlan, isSubmitting } = usePlanSubmit();
  return (
    <ReadyPlanForm
      context={context}
      persistOverrides={persistOverrides}
      submitPlan={submitPlan}
      isSubmitting={isSubmitting}
      Form={PlanFormStart}
      Log={PlanningLogStart}
    />
  );
}
