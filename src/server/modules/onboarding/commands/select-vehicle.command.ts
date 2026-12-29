import { Injectable } from '@nestjs/common';
import { resolveEnergyProfile } from '#/server/capabilities/vehicles/domain/resolveEnergyProfile';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import { completeOnboardingInputFromFleetSummary } from '#/server/modules/tesla/helpers/onboarding-identity';
import { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import { SaveVehicleIdentityCommand } from '#/server/modules/vehicles/commands/save-vehicle-identity.command';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';
import { selectFleetVehicleForOnboarding } from '../helpers/select-fleet-vehicle';
import {
  NO_TESLA_VEHICLE_MESSAGE,
  TESLA_IDENTITY_UNRESOLVED_MESSAGE,
  TESLA_VEHICLE_NOT_IN_FLEET_MESSAGE,
  VehicleSelectionError,
} from '../selection-error';

export type VehicleSelectionResult = {
  teslaVehicleId: string;
  vehicle: VehicleRow;
  profile: VehicleEnergyProfile;
  created: boolean;
};

@Injectable()
export class SelectVehicleCommand {
  constructor(
    private readonly fleet: GetTeslaFleetQuery,
    private readonly saveVehicleIdentity: SaveVehicleIdentityCommand,
  ) {}

  async execute({
    userId,
    teslaVehicleId,
  }: {
    userId: number;
    teslaVehicleId: string;
  }): Promise<VehicleSelectionResult> {
    const vehicles = (await this.fleet.execute({ userId })).vehicles;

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

    const persisted = await this.saveVehicleIdentity.execute({
      userId,
      input: inputRow,
    });

    return {
      teslaVehicleId: String(target.id),
      vehicle: persisted.vehicle,
      profile: resolveEnergyProfile(persisted.vehicle),
      created: persisted.created,
    };
  }
}
