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
import { CurrentDriver, type Driver } from '#/server/platform/http/driver';
import { ZodPipe } from '#/server/platform/http/validation';
import { sendItineraryInputSchema } from '#/shared/http/navigation';
import { TeslaAccessError } from './accessError';
import {
  getTeslaCurrentLocation,
  getTeslaVehiclePrefill,
} from './fleetProcedures';
import { readTeslaFleetSnapshot } from './fleetReader';
import { teslaAccessToApiError } from './mapTeslaError';
import { getSendItineraryCapability } from './sendItinerary/capability';
import { sendItineraryToTesla } from './sendItinerary/service';

const teslaVehiclesQuerySchema = z.strictObject({
  fresh: z.enum(['true', 'false']).optional(),
});

function driverCtx(driver: Driver) {
  return {
    ...driver,
    headers: new Headers(),
    getUserId: async () => driver.userId,
  };
}

function mapTeslaHttpError(error: unknown): never {
  if (error instanceof TeslaAccessError) {
    throw teslaAccessToApiError(error);
  }
  throw error;
}

@Controller('api/me/tesla')
export class TeslaController {
  @Get('vehicles')
  async vehicles(
    @CurrentDriver() driver: Driver,
    @Query(new ZodPipe(teslaVehiclesQuerySchema))
    query: z.infer<typeof teslaVehiclesQuerySchema>,
  ) {
    try {
      return await readTeslaFleetSnapshot(
        { db: driver.db, userId: driver.userId },
        { fresh: query.fresh === 'true' },
      );
    } catch (error) {
      mapTeslaHttpError(error);
    }
  }

  @Get('vehicle-location')
  async location(@CurrentDriver() driver: Driver, @Res() response: Response) {
    try {
      const location = await getTeslaCurrentLocation(driverCtx(driver));
      response.json(location);
    } catch (error) {
      mapTeslaHttpError(error);
    }
  }

  @Get('vehicle-suggestion')
  async suggestion(@CurrentDriver() driver: Driver) {
    try {
      return await getTeslaVehiclePrefill(driverCtx(driver));
    } catch (error) {
      mapTeslaHttpError(error);
    }
  }

  @Get('navigation-capabilities')
  capabilities() {
    return getSendItineraryCapability();
  }

  @Post('navigation-requests')
  @HttpCode(200)
  async navigation(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(sendItineraryInputSchema.strict()))
    input: z.infer<typeof sendItineraryInputSchema>,
  ) {
    try {
      return await sendItineraryToTesla(driverCtx(driver), input);
    } catch (error) {
      mapTeslaHttpError(error);
    }
  }
}
