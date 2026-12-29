import { Injectable } from '@nestjs/common';
import { OAuthError } from '#/server/modules/oauth/errors';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import type {
  SendItineraryInput,
  SendItineraryResult,
} from '#/shared/http/navigation';
import { pickTeslaVehicleForIdentity } from '#/shared/vehicles/teslaPick';
import type { TeslaVehicleSummary } from '../clients/tesla-fleet.client';
import { sendTeslaNavigationWaypoints } from '../clients/tesla-navigation.client';
import { teslaProvider } from '../clients/tesla-oauth.client';
import { itineraryStopsToTeslaWaypoints } from '../helpers/itinerary-waypoints';
import { mapTeslaCommandError } from '../helpers/map-tesla-command-error';
import { GetNavigationCapabilityQuery } from '../queries/get-navigation-capability.query';
import { GetTeslaFleetQuery } from '../queries/get-tesla-fleet.query';
import { TeslaAccessError } from '../tesla-access.error';

function hasOAuthScope(scope: string | null, expected: string): boolean {
  return scope?.split(/\s+/).includes(expected) ?? false;
}

function vinSuffix(vin: string): string {
  return vin.slice(-6);
}

@Injectable()
export class SendItineraryCommand {
  constructor(
    private readonly capability: GetNavigationCapabilityQuery,
    private readonly connectionStatus: GetConnectionStatusQuery,
    private readonly fleet: GetTeslaFleetQuery,
    private readonly vehicles: GetVehicleQuery,
    private readonly tokens: OAuthTokenService,
  ) {}

  async execute({
    userId,
    input,
  }: {
    userId: number;
    input: SendItineraryInput;
  }): Promise<SendItineraryResult> {
    const capability = await this.capability.execute();
    if (!capability.available) {
      throw new TeslaAccessError(
        'precondition_failed',
        capability.reason ??
          'Send to Tesla is not enabled for this deployment.',
      );
    }

    await this.assertTeslaCommandScope(userId);
    const target = await this.resolveCommandVehicle(userId, input.vehicleId);
    const waypoints = itineraryStopsToTeslaWaypoints(input.result);
    try {
      const accessToken = await this.tokens.getFreshAccessToken(
        teslaProvider,
        userId,
        'vehicle_cmds',
      );
      const command = await sendTeslaNavigationWaypoints({
        accessToken,
        vin: target.vin,
        waypoints,
      });
      return {
        sent: true,
        vehicleDisplayName: target.displayName,
        vinSuffix: vinSuffix(target.vin),
        stopCount: waypoints.length,
        command: command.command,
      };
    } catch (err) {
      if (err instanceof OAuthError) {
        throw mapTeslaCommandError(err);
      }
      throw err;
    }
  }

  private async assertTeslaCommandScope(userId: number): Promise<void> {
    const status = await this.connectionStatus.execute({
      provider: teslaProvider,
      userId,
    });
    if (!status.linked) {
      throw new TeslaAccessError(
        'precondition_failed',
        'Tesla account not linked.',
      );
    }
    if (!hasOAuthScope(status.scope, 'vehicle_cmds')) {
      throw new TeslaAccessError(
        'precondition_failed',
        'Tesla account must be reconnected with vehicle command access before sending navigation.',
      );
    }
  }

  private async resolveCommandVehicle(
    userId: number,
    vehicleId: string | undefined,
  ): Promise<TeslaVehicleSummary & { vin: string }> {
    const vehicles = (await this.fleet.execute({ userId })).vehicles;
    const persistedVehicle = await this.vehicles.execute({ userId });
    let target: TeslaVehicleSummary | null;
    if (vehicleId) {
      target = vehicles.find((vehicle) => vehicle.id === vehicleId) ?? null;
    } else {
      target =
        pickTeslaVehicleForIdentity(vehicles, persistedVehicle) ??
        vehicles[0] ??
        null;
    }
    if (!target) {
      throw new TeslaAccessError(
        'precondition_failed',
        'No Tesla vehicle found for this account.',
      );
    }
    if (!target.vin) {
      throw new TeslaAccessError(
        'precondition_failed',
        'Selected Tesla vehicle is missing a VIN.',
      );
    }
    return { ...target, vin: target.vin };
  }
}
