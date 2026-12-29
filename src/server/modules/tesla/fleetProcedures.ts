import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import { fleetVehicleWithOnboardingIdentity } from './helpers/onboarding-identity';
import { GetTeslaFleetQuery } from './queries/get-tesla-fleet.query';
import { GetTeslaLocationQuery } from './queries/get-tesla-location.query';
import { GetTeslaVehicleSuggestionQuery } from './queries/get-tesla-vehicle-suggestion.query';
import { TeslaFleetCache } from './tesla-fleet.cache';
import type { TeslaAuthedContext } from './types';

function fleetQuery(db: Kysely<Database>): GetTeslaFleetQuery {
  return new GetTeslaFleetQuery(
    new GetConnectionStatusQuery(db),
    new OAuthTokenService(db),
    new TeslaFleetCache(),
  );
}

export async function listTeslaVehicles(ctx: TeslaAuthedContext) {
  const snapshot = await fleetQuery(ctx.db).execute({ userId: ctx.userId });
  return snapshot.vehicles.map((vehicle) =>
    fleetVehicleWithOnboardingIdentity(vehicle),
  );
}

export async function refreshTeslaVehicles(ctx: TeslaAuthedContext) {
  return fleetQuery(ctx.db).execute({ userId: ctx.userId, fresh: true });
}

export async function getTeslaCurrentLocation(ctx: TeslaAuthedContext) {
  return new GetTeslaLocationQuery(
    fleetQuery(ctx.db),
    new GetVehicleQuery(ctx.db),
  ).execute({ userId: ctx.userId });
}

export async function getTeslaVehiclePrefill(ctx: TeslaAuthedContext) {
  return new GetTeslaVehicleSuggestionQuery(
    fleetQuery(ctx.db),
    new GetVehicleQuery(ctx.db),
  ).execute({ userId: ctx.userId });
}
