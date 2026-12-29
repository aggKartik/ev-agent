import { Injectable } from '@nestjs/common';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import type { TeslaCurrentLocation } from '#/shared/tesla/client';
import { pickTeslaVehicleForIdentity } from '#/shared/vehicles/teslaPick';
import type { TeslaVehicleSummary } from '../clients/tesla-fleet.client';
import { TeslaAccessError } from '../tesla-access.error';
import { GetTeslaFleetQuery } from './get-tesla-fleet.query';

function hasVehicleLocation(
  vehicle: TeslaVehicleSummary | null,
): vehicle is TeslaVehicleSummary & {
  latitude: number;
  longitude: number;
} {
  if (!vehicle) {
    return false;
  }
  return vehicle.latitude !== null && vehicle.longitude !== null;
}

@Injectable()
export class GetTeslaLocationQuery {
  constructor(
    private readonly fleet: GetTeslaFleetQuery,
    private readonly vehicles: GetVehicleQuery,
  ) {}

  async execute({ userId }: { userId: number }): Promise<TeslaCurrentLocation> {
    let vehicles: TeslaVehicleSummary[];
    try {
      vehicles = (await this.fleet.execute({ userId })).vehicles;
    } catch (err) {
      if (
        err instanceof TeslaAccessError &&
        err.code === 'precondition_failed'
      ) {
        return null;
      }
      throw err;
    }

    const row = await this.vehicles.execute({ userId });
    const target =
      pickTeslaVehicleForIdentity(vehicles, row) ?? vehicles[0] ?? null;
    if (!hasVehicleLocation(target)) {
      return null;
    }

    return {
      lat: target.latitude,
      lng: target.longitude,
      asOf: target.gpsAsOf,
    };
  }
}
