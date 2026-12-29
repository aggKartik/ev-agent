import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { vehicleOverridePatch } from '#/client/features/plan/helpers/vehicleOverridePatch';
import { patchVehicle } from '#/client/lib/api';
import {
  invalidatePlanContext,
  invalidateVehicle,
} from '#/client/lib/queryKeys';
import type { PlanRequest } from '#/shared/plan/contracts';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';

export function usePersistVehicleOverridesRest(
  userId: string,
  profile: VehicleEnergyProfile | null,
) {
  const queryClient = useQueryClient();

  return useCallback(
    (request: PlanRequest) => {
      if (!profile) return;
      const patch = vehicleOverridePatch(profile, request);
      if (!patch) return;
      void patchVehicle(patch).then(async () => {
        await invalidateVehicle(queryClient, userId);
        await invalidatePlanContext(queryClient, userId);
      });
    },
    [profile, queryClient, userId],
  );
}
