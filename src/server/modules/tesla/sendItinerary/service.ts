import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import { SendItineraryCommand } from '../commands/send-itinerary.command';
import { GetNavigationCapabilityQuery } from '../queries/get-navigation-capability.query';
import { GetTeslaFleetQuery } from '../queries/get-tesla-fleet.query';
import { TeslaFleetCache } from '../tesla-fleet.cache';
import type { TeslaAuthedContext } from '../types';
import type { SendItineraryInput, SendItineraryResult } from './contracts';

/** Thin wrapper around {@link SendItineraryCommand}. */
export async function sendItineraryToTesla(
  ctx: TeslaAuthedContext,
  input: SendItineraryInput,
): Promise<SendItineraryResult> {
  const fleet = new GetTeslaFleetQuery(
    new GetConnectionStatusQuery(ctx.db),
    new OAuthTokenService(ctx.db),
    new TeslaFleetCache(),
  );
  return new SendItineraryCommand(
    new GetNavigationCapabilityQuery(),
    new GetConnectionStatusQuery(ctx.db),
    fleet,
    new GetVehicleQuery(ctx.db),
    new OAuthTokenService(ctx.db),
  ).execute({ userId: ctx.userId, input });
}
