import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentDriver, type Driver } from '#/server/common/http/driver';
import { ZodPipe } from '#/server/common/pipes/validation';
import { sendItineraryInputSchema } from '#/shared/http/navigation';
import { SendItineraryCommand } from './commands/send-itinerary.command';
import { teslaAccessToApiError } from './helpers/map-tesla-error';
import { GetNavigationCapabilityQuery } from './queries/get-navigation-capability.query';
import { GetTeslaFleetQuery } from './queries/get-tesla-fleet.query';
import { GetTeslaLocationQuery } from './queries/get-tesla-location.query';
import { GetTeslaVehicleSuggestionQuery } from './queries/get-tesla-vehicle-suggestion.query';
import { TeslaAccessError } from './tesla-access.error';

const teslaVehiclesQuerySchema = z.strictObject({
  fresh: z.enum(['true', 'false']).optional(),
});

function mapTeslaHttpError(error: unknown): never {
  if (error instanceof TeslaAccessError) {
    throw teslaAccessToApiError(error);
  }
  throw error;
}

@Controller('api/me/tesla')
export class TeslaController {
  constructor(
    private readonly getTeslaFleet: GetTeslaFleetQuery,
    private readonly getTeslaLocation: GetTeslaLocationQuery,
    private readonly getTeslaVehicleSuggestion: GetTeslaVehicleSuggestionQuery,
    private readonly getNavigationCapability: GetNavigationCapabilityQuery,
    private readonly sendItinerary: SendItineraryCommand,
  ) {}

  @Get('vehicles')
  async vehicles(
    @CurrentDriver() driver: Driver,
    @Query(new ZodPipe(teslaVehiclesQuerySchema))
    query: z.infer<typeof teslaVehiclesQuerySchema>,
  ) {
    try {
      return await this.getTeslaFleet.execute({
        userId: driver.userId,
        fresh: query.fresh === 'true',
      });
    } catch (error) {
      mapTeslaHttpError(error);
    }
  }

  @Get('vehicle-location')
  async location(@CurrentDriver() driver: Driver, @Res() response: Response) {
    try {
      const location = await this.getTeslaLocation.execute({
        userId: driver.userId,
      });
      response.json(location);
    } catch (error) {
      mapTeslaHttpError(error);
    }
  }

  @Get('vehicle-suggestion')
  async suggestion(@CurrentDriver() driver: Driver) {
    try {
      return await this.getTeslaVehicleSuggestion.execute({
        userId: driver.userId,
      });
    } catch (error) {
      mapTeslaHttpError(error);
    }
  }

  @Get('navigation-capabilities')
  async capabilities() {
    return this.getNavigationCapability.execute();
  }

  @Post('navigation-requests')
  @HttpCode(200)
  async navigation(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(sendItineraryInputSchema.strict()))
    input: z.infer<typeof sendItineraryInputSchema>,
  ) {
    try {
      return await this.sendItinerary.execute({
        userId: driver.userId,
        input,
      });
    } catch (error) {
      mapTeslaHttpError(error);
    }
  }
}
