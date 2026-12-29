import { Injectable } from '@nestjs/common';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import type { TeslaVehicleSuggestion } from '#/shared/tesla/client';
import { pickTeslaVehicleForIdentity } from '#/shared/vehicles/teslaPick';
import type { TeslaVehicleSummary } from '../clients/tesla-fleet.client';
import { teslaPrefillVehicleFromFleetSummary } from '../helpers/onboarding-identity';
import { TeslaAccessError } from '../tesla-access.error';
import { GetTeslaFleetQuery } from './get-tesla-fleet.query';

@Injectable()
export class GetTeslaVehicleSuggestionQuery {
  constructor(
    private readonly fleet: GetTeslaFleetQuery,
    private readonly vehicles: GetVehicleQuery,
  ) {}

  async execute({
    userId,
  }: {
    userId: number;
  }): Promise<TeslaVehicleSuggestion> {
    let vehicles: TeslaVehicleSummary[];
    try {
      vehicles = (await this.fleet.execute({ userId })).vehicles;
    } catch (err) {
      if (
        err instanceof TeslaAccessError &&
        err.code === 'precondition_failed'
      ) {
        return { linked: false };
      }
      throw err;
    }

    const row = await this.vehicles.execute({ userId });
    const target =
      pickTeslaVehicleForIdentity(vehicles, row) ?? vehicles[0] ?? null;
    if (!target) {
      return { linked: true, vehicle: null };
    }

    return {
      linked: true,
      vehicle: teslaPrefillVehicleFromFleetSummary(target),
    };
  }
}
