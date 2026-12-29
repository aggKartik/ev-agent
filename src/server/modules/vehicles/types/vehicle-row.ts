import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';

/**
 * Re-export the wire type under its domain name so downstream callers
 * (resolveEnergyProfile and vehicle commands) can import from a
 * single place without dragging the whole contracts module in.
 */
export type { VehicleEnergyProfile };

/**
 * The shape we accept from `db.selectFrom('vehicles')`. Kept narrow so the
 * domain layer doesn't import Kysely's `Selectable<>` machinery.
 */
export type VehicleRow = {
  id: number;
  userId: number;
  make: string;
  model: string;
  year: string;
  vin: string | null;
  teslaVehicleId: string | null;
  targetArrivalSocPercent: number;
  postChargeSocPercent: number;
  overrideUsableRangeMiles: number | null;
  overrideBatteryCapacityKwh: number | null;
  overrideConsumptionWhPerMile: number | null;
  overrideConnectorTypes: string[] | null;
};
