import { useCallback } from 'react';
import { vehicleOverridePatch } from '#/features/plan/hooks/vehicleOverridePatch';
import { trpc } from '#/lib/trpc';
import type { PlanRequest } from '#/shared/plan/contracts';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';

/**
 * Single-purpose hook: persist any **Driver Override** that diverges from
 * the resolved **Energy Profile** they're submitting against. Fire-and-
 * forget; we don't block the plan stream on the upsert.
 *
 * The diff is intentionally done in the client because the server already
 * persisted the catalog math via `plan.context`; resending overrides
 * unchanged would just churn `updated_at`. Real divergence (kWh changed,
 * connector toggled) gets a single `vehicle.upsertOverrides` call.
 */
export function usePersistVehicleOverrides(
  profile: VehicleEnergyProfile | null,
) {
  const upsert = trpc.vehicle.upsertOverrides.useMutation();

  return useCallback(
    (request: PlanRequest) => {
      if (!profile) return;
      const patch = vehicleOverridePatch(profile, request);
      if (!patch) return;
      upsert.mutate(patch);
    },
    [profile, upsert],
  );
}
