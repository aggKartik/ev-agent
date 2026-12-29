import { Injectable } from '@nestjs/common';
import { NotLinkedError } from '#/server/modules/oauth/errors';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import type { TeslaFleetSnapshot } from '#/shared/tesla/client';
import {
  fetchVehiclesWithState,
  type TeslaVehicleSummary,
} from '../clients/tesla-fleet.client';
import { teslaProvider } from '../clients/tesla-oauth.client';
import { mapFleetLoadError } from '../helpers/map-fleet-load-error';
import { fleetVehicleWithOnboardingIdentity } from '../helpers/onboarding-identity';
import { teslaRegion } from '../tesla.config';
import { TeslaFleetCache } from '../tesla-fleet.cache';

/**
 * Fleet list plus the timestamp of the load that produced it.
 * Honors the process-local cache. `fresh` invalidates the cache first.
 * Token refresh through {@link OAuthTokenService} is the one query-write exception.
 */
@Injectable()
export class GetTeslaFleetQuery {
  constructor(
    private readonly connectionStatus: GetConnectionStatusQuery,
    private readonly tokens: OAuthTokenService,
    private readonly cache: TeslaFleetCache,
  ) {}

  async execute({
    userId,
    fresh = false,
  }: {
    userId: number;
    fresh?: boolean;
  }): Promise<TeslaFleetSnapshot> {
    if (fresh) {
      this.cache.invalidate(userId);
    }
    try {
      const vehicles = await this.loadVehicles(userId);
      const cached = this.cache.getCachedEntry(userId);
      const fetchedAt = cached?.fetchedAt ?? Date.now();
      return {
        vehicles: vehicles.map(fleetVehicleWithOnboardingIdentity),
        refreshedAt: new Date(fetchedAt).toISOString(),
      };
    } catch (error) {
      mapFleetLoadError(error);
    }
  }

  private async loadVehicles(userId: number): Promise<TeslaVehicleSummary[]> {
    const linked = await this.connectionStatus.execute({
      provider: teslaProvider,
      userId,
    });
    if (!linked.linked) {
      this.cache.invalidate(userId);
      throw new NotLinkedError(teslaProvider.slug);
    }

    const cached = this.cache.getCached(userId);
    if (cached) return cached;

    const accessToken = await this.tokens.getFreshAccessToken(
      teslaProvider,
      userId,
    );
    const vehicles = await fetchVehiclesWithState({
      accessToken,
      region: teslaRegion(),
    });
    this.cache.setCached(userId, vehicles);
    return vehicles;
  }
}
