import { Module } from '@nestjs/common';
import { registerProvider } from '../oauth/oauth-provider.registry';
import { OAuthTokenService } from '../oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '../oauth/queries/get-connection-status.query';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { teslaProvider } from './clients/tesla-oauth.client';
import { SendItineraryCommand } from './commands/send-itinerary.command';
import { GetNavigationCapabilityQuery } from './queries/get-navigation-capability.query';
import { GetTeslaFleetQuery } from './queries/get-tesla-fleet.query';
import { GetTeslaLocationQuery } from './queries/get-tesla-location.query';
import { GetTeslaVehicleSuggestionQuery } from './queries/get-tesla-vehicle-suggestion.query';
import { TeslaController } from './tesla.controller';
import { TeslaFleetCache } from './tesla-fleet.cache';
import { TeslaPublicKeyController } from './tesla-public-key.controller';

@Module({
  imports: [VehiclesModule],
  controllers: [TeslaController, TeslaPublicKeyController],
  providers: [
    TeslaFleetCache,
    OAuthTokenService,
    GetConnectionStatusQuery,
    GetTeslaFleetQuery,
    GetTeslaLocationQuery,
    GetTeslaVehicleSuggestionQuery,
    GetNavigationCapabilityQuery,
    SendItineraryCommand,
  ],
  exports: [
    GetTeslaFleetQuery,
    TeslaFleetCache,
    GetTeslaLocationQuery,
    GetTeslaVehicleSuggestionQuery,
    GetNavigationCapabilityQuery,
    SendItineraryCommand,
  ],
})
export class TeslaModule {
  constructor() {
    registerProvider(teslaProvider);
  }
}
