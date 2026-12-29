import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { patchVehicle } from '#/lib/api';
import { invalidatePlanContext, invalidateVehicle } from '#/lib/queryKeys';
import type { PlanRequest } from '#/shared/plan/contracts';
import type {
  VehicleEnergyProfile,
  VehicleOverrides,
} from '#/shared/vehicles/contracts';
import {
  connectorSetsDifferForOverride,
  numericValuesDifferForOverride,
} from '#/shared/vehicles/overrideCompare';

export function usePersistVehicleOverridesRest(
  userId: string,
  profile: VehicleEnergyProfile | null,
) {
  const queryClient = useQueryClient();

  return useCallback(
    (request: PlanRequest) => {
      if (!profile) return;
      const overrides = computeOverrides(profile, request);
      const preferences = computePreferenceDelta(profile, request);
      const hasOverrideUpdate = Object.values(overrides).some(
        (v) => v !== undefined,
      );
      const hasPreferenceUpdate = Object.values(preferences).some(
        (v) => v !== undefined,
      );
      if (!hasOverrideUpdate && !hasPreferenceUpdate) return;
      void patchVehicle({
        overrides: hasOverrideUpdate ? overrides : undefined,
        preferences: hasPreferenceUpdate ? preferences : undefined,
      }).then(async () => {
        await invalidateVehicle(queryClient, userId);
        await invalidatePlanContext(queryClient, userId);
      });
    },
    [profile, queryClient, userId],
  );
}

function computeOverrides(
  profile: VehicleEnergyProfile,
  request: PlanRequest,
): VehicleOverrides {
  return {
    usableRangeMiles: numericOverride(
      request.usableRangeMiles,
      profile.usableRangeMiles,
    ),
    batteryCapacityKWh: numericOverride(
      request.batteryCapacityKWh,
      profile.batteryCapacityKWh,
    ),
    consumptionWhPerMile: numericOverride(
      request.consumptionWhPerMile,
      profile.consumptionWhPerMile,
    ),
    connectorTypes: connectorOverride(
      request.connectorTypes,
      profile.connectorTypes,
    ),
  };
}

function computePreferenceDelta(
  profile: VehicleEnergyProfile,
  request: PlanRequest,
): { targetArrivalSocPercent?: number; postChargeSocPercent?: number } {
  const out: {
    targetArrivalSocPercent?: number;
    postChargeSocPercent?: number;
  } = {};
  if (
    request.targetArrivalSocPercent !==
    profile.preferences.targetArrivalSocPercent
  ) {
    out.targetArrivalSocPercent = request.targetArrivalSocPercent;
  }
  if (
    request.postChargeSocPercent !== profile.preferences.postChargeSocPercent
  ) {
    out.postChargeSocPercent = request.postChargeSocPercent;
  }
  return out;
}

function numericOverride(
  value: number,
  resolved: number,
): number | null | undefined {
  if (!numericValuesDifferForOverride(value, resolved)) return undefined;
  return value;
}

function connectorOverride(
  value: VehicleEnergyProfile['connectorTypes'],
  resolved: VehicleEnergyProfile['connectorTypes'],
): VehicleOverrides['connectorTypes'] {
  if (!connectorSetsDifferForOverride(value, resolved)) return undefined;
  return value;
}
