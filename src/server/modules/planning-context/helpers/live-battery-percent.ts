import type { VehicleRow } from '#/server/modules/vehicles/types/vehicle-row';
import type { TeslaVehicleSummary } from '#/shared/tesla/client';
import { pickTeslaVehicleForIdentity } from '#/shared/vehicles/teslaPick';

function teslaVehicleMatchingSavedIdentity(
  fleet: TeslaVehicleSummary[],
  vehicle: VehicleRow,
): TeslaVehicleSummary | null {
  const teslaVehicleId = vehicle.teslaVehicleId?.trim();
  if (teslaVehicleId) {
    const byId = fleet.find((entry) => entry.id === teslaVehicleId);
    if (byId) return byId;
  }

  const vin = vehicle.vin?.trim().toUpperCase();
  if (vin) {
    const byVin = fleet.find(
      (entry) => entry.vin && entry.vin.toUpperCase() === vin,
    );
    if (byVin) return byVin;
  }

  return null;
}

function batteryPercentFromFleet(
  fleet: TeslaVehicleSummary[],
  vehicle: VehicleRow,
  options: { fallbackToFirst?: boolean } = {},
): number | null {
  const matched = teslaVehicleMatchingSavedIdentity(fleet, vehicle);
  const target =
    matched ??
    (options.fallbackToFirst
      ? (pickTeslaVehicleForIdentity(fleet, vehicle) ?? fleet[0] ?? null)
      : null);
  return target?.usableBatteryLevel ?? target?.batteryLevel ?? null;
}

/** Pack SOC % from Fleet telemetry for the saved vehicle. No first-car fallback. */
export function liveBatteryPercentFromFleet(
  fleet: TeslaVehicleSummary[],
  vehicle: VehicleRow,
): number | null {
  return batteryPercentFromFleet(fleet, vehicle);
}
