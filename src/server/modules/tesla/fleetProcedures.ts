import { getVehicle } from '#/server/capabilities/vehicles/store';
import type { TeslaVehicleSummary } from '#/server/integrations/tesla/fleet/fleet-api';
import {
  fleetVehicleWithOnboardingIdentity,
  teslaPrefillVehicleFromFleetSummary,
} from '#/server/integrations/tesla/onboardingIdentity';
import { pickTeslaVehicleForIdentity } from '#/shared/vehicles/teslaPick';
import { TeslaAccessError } from './accessError';
import { readTeslaFleetForDriver, readTeslaFleetSnapshot } from './fleetReader';
import type { TeslaAuthedContext } from './types';

function driverFromCtx(ctx: TeslaAuthedContext) {
  return { db: ctx.db, userId: ctx.userId };
}

async function loadVehiclesOrNullWhenUnlinked(
  ctx: TeslaAuthedContext,
): Promise<TeslaVehicleSummary[] | null> {
  try {
    return await readTeslaFleetForDriver(driverFromCtx(ctx));
  } catch (err) {
    if (err instanceof TeslaAccessError && err.code === 'precondition_failed') {
      return null;
    }
    throw err;
  }
}

async function pickDriverVehicle(
  ctx: TeslaAuthedContext,
  vehicles: TeslaVehicleSummary[],
): Promise<TeslaVehicleSummary | null> {
  const row = await getVehicle(ctx.db, ctx.userId);
  return pickTeslaVehicleForIdentity(vehicles, row) ?? vehicles[0] ?? null;
}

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

export async function listTeslaVehicles(ctx: TeslaAuthedContext) {
  const list = await readTeslaFleetForDriver(driverFromCtx(ctx));
  return list.map(fleetVehicleWithOnboardingIdentity);
}

export async function refreshTeslaVehicles(ctx: TeslaAuthedContext) {
  return readTeslaFleetSnapshot(driverFromCtx(ctx), { fresh: true });
}

export async function getTeslaCurrentLocation(ctx: TeslaAuthedContext) {
  const vehicles = await loadVehiclesOrNullWhenUnlinked(ctx);
  if (!vehicles) {
    return null;
  }

  const target = await pickDriverVehicle(ctx, vehicles);
  if (!hasVehicleLocation(target)) {
    return null;
  }

  return {
    lat: target.latitude,
    lng: target.longitude,
    asOf: target.gpsAsOf,
  };
}

export async function getTeslaVehiclePrefill(ctx: TeslaAuthedContext) {
  const vehicles = await loadVehiclesOrNullWhenUnlinked(ctx);
  if (!vehicles) {
    return { linked: false as const };
  }

  const target = await pickDriverVehicle(ctx, vehicles);
  if (!target) {
    return { linked: true as const, vehicle: null };
  }

  return {
    linked: true as const,
    vehicle: teslaPrefillVehicleFromFleetSummary(target),
  };
}
