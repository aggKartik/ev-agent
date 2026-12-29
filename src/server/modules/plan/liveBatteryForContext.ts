import { TRPCError } from '@trpc/server';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import type { TeslaVehicleSummary } from '#/server/integrations/tesla/fleet/fleet-api';
import { loadTeslaFleetVehiclesProtected } from '#/server/modules/tesla/loadFleetTrpc';
import type { Context } from '#/server/platform/context';
import type { Driver } from '#/server/platform/http/driver';
import { pickTeslaVehicleForIdentity } from '#/shared/vehicles/teslaPick';

type AuthedCtx = Context & { userId: number };

const LIVE_BATTERY_TRPC_SILENT_CODES = new Set<string>([
  'PRECONDITION_FAILED',
  'PRECONDITION_REQUIRED',
  'BAD_GATEWAY',
]);

/** Narrow Driver identity used to load Fleet telemetry for planning context. */
export type PlanningFleetDriver = Pick<Driver, 'db' | 'userId'>;

/**
 * REST planning-context loads Fleet telemetry through this reader.
 * Tests inject a mock; parent wiring can replace the default provider.
 */
export type PlanningFleetReader = (
  driver: PlanningFleetDriver,
) => Promise<TeslaVehicleSummary[]>;

export const PLANNING_FLEET_READER = Symbol('PLANNING_FLEET_READER');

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

/**
 * Best-effort pack SOC % from Tesla Fleet for the Driver's persisted vehicle.
 * Returns `null` when Tesla is not linked or telemetry is missing.
 */
export async function liveBatteryPercentForPlanContext(args: {
  ctx: AuthedCtx;
  vehicle: VehicleRow | null;
}): Promise<number | null> {
  if (!args.vehicle) return null;
  try {
    const fleet = await loadTeslaFleetVehiclesProtected(args.ctx);
    return batteryPercentFromFleet(fleet, args.vehicle, {
      fallbackToFirst: true,
    });
  } catch (err) {
    if (
      err instanceof TRPCError &&
      LIVE_BATTERY_TRPC_SILENT_CODES.has(err.code)
    ) {
      return null;
    }
    throw err;
  }
}

/**
 * Driver-based live battery lookup for REST planning-context.
 * Returns `null` when Tesla is unlinked, asleep, failing, or has no telemetry.
 */
export async function liveBatteryPercentForDriver(args: {
  driver: PlanningFleetDriver;
  vehicle: VehicleRow | null;
  loadFleet: PlanningFleetReader;
}): Promise<number | null> {
  if (!args.vehicle) return null;
  try {
    const fleet = await args.loadFleet({
      db: args.driver.db,
      userId: args.driver.userId,
    });
    return batteryPercentFromFleet(fleet, args.vehicle);
  } catch {
    return null;
  }
}
