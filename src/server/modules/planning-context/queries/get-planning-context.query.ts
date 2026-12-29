import { Injectable } from '@nestjs/common';
import { resolveEnergyProfile } from '#/server/capabilities/vehicles/domain/resolveEnergyProfile';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import type { PlanContextResponse } from '#/shared/plan/contracts';
import { getPlanActivityCatalog } from '#/shared/plan/helpers';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';
import { liveBatteryPercentFromFleet } from '../helpers/live-battery-percent';

@Injectable()
export class GetPlanningContextQuery {
  constructor(
    private readonly vehicles: GetVehicleQuery,
    private readonly fleet: GetTeslaFleetQuery,
  ) {}

  async execute({
    userId,
  }: {
    userId: number;
  }): Promise<PlanContextResponse<VehicleEnergyProfile | null>> {
    const vehicle = await this.vehicles.execute({ userId });
    return {
      activities: getPlanActivityCatalog(),
      vehicleProfile: vehicle ? resolveEnergyProfile(vehicle) : null,
      liveBatteryPercent: await this.liveBatteryPercent(userId, vehicle),
    };
  }

  private async liveBatteryPercent(
    userId: number,
    vehicle: VehicleRow | null,
  ): Promise<number | null> {
    if (!vehicle) return null;
    try {
      const fleet = (await this.fleet.execute({ userId })).vehicles;
      return liveBatteryPercentFromFleet(fleet, vehicle);
    } catch {
      return null;
    }
  }
}
