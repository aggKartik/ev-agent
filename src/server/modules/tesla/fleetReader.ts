import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import type { TeslaFleetSnapshot } from '#/shared/tesla/client';
import type { TeslaVehicleSummary } from './clients/tesla-fleet.client';
import { GetTeslaFleetQuery } from './queries/get-tesla-fleet.query';
import { TeslaFleetCache } from './tesla-fleet.cache';

/** Narrow Driver input for Fleet reads. Planning context still uses this wrapper. */
export type TeslaFleetDriver = {
  db: Kysely<Database>;
  userId: number;
};

export type { TeslaFleetSnapshot };

function fleetQuery(db: Kysely<Database>): GetTeslaFleetQuery {
  return new GetTeslaFleetQuery(
    new GetConnectionStatusQuery(db),
    new OAuthTokenService(db),
    new TeslaFleetCache(),
  );
}

function withoutOnboardingIdentity(
  vehicles: TeslaFleetSnapshot['vehicles'],
): TeslaVehicleSummary[] {
  return vehicles.map(
    ({ onboardingIdentity: _identity, ...vehicle }) => vehicle,
  );
}

/**
 * Thin wrapper around {@link GetTeslaFleetQuery} for callers that have not
 * been converted yet.
 */
export async function readTeslaFleetForDriver(
  driver: TeslaFleetDriver,
): Promise<TeslaVehicleSummary[]> {
  const snapshot = await fleetQuery(driver.db).execute({
    userId: driver.userId,
  });
  return withoutOnboardingIdentity(snapshot.vehicles);
}

/**
 * Fleet list plus the timestamp of the load that produced it.
 * `fresh` invalidates the cache first so the next read hits Tesla.
 */
export async function readTeslaFleetSnapshot(
  driver: TeslaFleetDriver,
  options: { fresh?: boolean } = {},
): Promise<TeslaFleetSnapshot> {
  return fleetQuery(driver.db).execute({
    userId: driver.userId,
    fresh: options.fresh,
  });
}
