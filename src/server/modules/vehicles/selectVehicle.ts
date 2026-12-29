import { resolveEnergyProfile } from '#/server/capabilities/vehicles/domain/resolveEnergyProfile';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import { completeOnboardingAtomic } from '#/server/capabilities/vehicles/store';
import { completeOnboardingInputFromFleetSummary } from '#/server/integrations/tesla/onboardingIdentity';
import {
  readTeslaFleetForDriver,
  type TeslaFleetDriver,
} from '#/server/modules/tesla/fleetReader';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';
import { selectFleetVehicleForOnboarding } from './selectFleetVehicleForOnboarding';
import {
  NO_TESLA_VEHICLE_MESSAGE,
  TESLA_IDENTITY_UNRESOLVED_MESSAGE,
  TESLA_VEHICLE_NOT_IN_FLEET_MESSAGE,
  VehicleSelectionError,
} from './selectionError';

export type VehicleSelectionResult = {
  teslaVehicleId: string;
  vehicle: VehicleRow;
  profile: VehicleEnergyProfile;
  created: boolean;
};

export async function selectVehicleFromTesla(
  driver: TeslaFleetDriver,
  teslaVehicleId: string,
): Promise<VehicleSelectionResult> {
  const vehicles = await readTeslaFleetForDriver(driver);

  if (vehicles.length === 0) {
    throw new VehicleSelectionError(NO_TESLA_VEHICLE_MESSAGE);
  }

  const target = selectFleetVehicleForOnboarding(vehicles, teslaVehicleId);
  if (!target) {
    throw new VehicleSelectionError(TESLA_VEHICLE_NOT_IN_FLEET_MESSAGE);
  }

  const inputRow = completeOnboardingInputFromFleetSummary(target);
  if (!inputRow) {
    throw new VehicleSelectionError(TESLA_IDENTITY_UNRESOLVED_MESSAGE);
  }

  const persisted = await completeOnboardingAtomic(
    driver.db,
    driver.userId,
    inputRow,
  );

  return {
    teslaVehicleId: String(target.id),
    vehicle: persisted.vehicle,
    profile: resolveEnergyProfile(persisted.vehicle),
    created: persisted.created,
  };
}
