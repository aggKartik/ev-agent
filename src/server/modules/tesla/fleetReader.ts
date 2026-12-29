import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import {
  getCachedEntry,
  invalidate,
} from '#/server/integrations/tesla/fleet/cache';
import type { TeslaVehicleSummary } from '#/server/integrations/tesla/fleet/fleet-api';
import { loadTeslaFleetVehiclesForInternalUser } from '#/server/integrations/tesla/fleet/loadUserFleet';
import type { TeslaVehicleClientRow } from '#/server/integrations/tesla/onboardingIdentity';
import { fleetVehicleWithOnboardingIdentity } from '#/server/integrations/tesla/onboardingIdentity';
import { NotLinkedError, OAuthError } from '#/server/oauth/errors';
import { TeslaAccessError } from './accessError';

/** Narrow Driver input for Fleet reads. Child C can consume this without tRPC. */
export type TeslaFleetDriver = {
  db: Kysely<Database>;
  userId: number;
};

export type TeslaFleetSnapshot = {
  vehicles: TeslaVehicleClientRow[];
  refreshedAt: string;
};

const PARTNER_PRECONDITION_MESSAGE =
  'Tesla Fleet partner is not registered for this domain, or the public key URL is not reachable. Set TESLA_FLEET_PUBLIC_KEY_PEM, verify it is served at /.well-known/appspecific/com.tesla.3p.public-key.pem on the same host as OAUTH_BASE_URL, then run npm run tesla:register-partner.';

function mapFleetLoadError(error: unknown): never {
  if (error instanceof NotLinkedError) {
    throw new TeslaAccessError(
      'precondition_failed',
      'Tesla account not linked.',
      { cause: error },
    );
  }
  if (error instanceof OAuthError) {
    if (error.code.toLowerCase() === 'http_412') {
      throw new TeslaAccessError(
        'precondition_required',
        PARTNER_PRECONDITION_MESSAGE,
        { cause: error },
      );
    }
    throw new TeslaAccessError('bad_gateway', error.message, { cause: error });
  }
  throw error;
}

/**
 * Typed Fleet reader for REST, tRPC, and planning-context callers.
 * Honors the process-local cache and never issues a vehicle command.
 */
export async function readTeslaFleetForDriver(
  driver: TeslaFleetDriver,
): Promise<TeslaVehicleSummary[]> {
  try {
    return await loadTeslaFleetVehiclesForInternalUser({
      db: driver.db,
      userId: driver.userId,
    });
  } catch (error) {
    mapFleetLoadError(error);
  }
}

function snapshotFromCache(
  driver: TeslaFleetDriver,
  vehicles: TeslaVehicleSummary[],
): TeslaFleetSnapshot {
  const cached = getCachedEntry(driver.userId);
  const fetchedAt = cached?.fetchedAt ?? Date.now();
  return {
    vehicles: vehicles.map(fleetVehicleWithOnboardingIdentity),
    refreshedAt: new Date(fetchedAt).toISOString(),
  };
}

/**
 * Fleet list plus the timestamp of the load that produced it.
 * `fresh` invalidates the cache first so the next read hits Tesla.
 */
export async function readTeslaFleetSnapshot(
  driver: TeslaFleetDriver,
  options: { fresh?: boolean } = {},
): Promise<TeslaFleetSnapshot> {
  if (options.fresh) {
    invalidate(driver.userId);
  }
  const vehicles = await readTeslaFleetForDriver(driver);
  return snapshotFromCache(driver, vehicles);
}
