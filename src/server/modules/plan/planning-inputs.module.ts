import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';
import {
  retrieveAddressViaMapbox,
  reverseGeocodeViaMapbox,
} from '#/server/capabilities/addresses/adapters/mapbox/retrieve';
import { suggestAddressesViaMapbox } from '#/server/capabilities/addresses/adapters/mapbox/suggest';
import { resolveEnergyProfile } from '#/server/capabilities/vehicles/domain/resolveEnergyProfile';
import { getVehicle } from '#/server/capabilities/vehicles/store';
import { CurrentDriver, type Driver } from '#/server/platform/http/driver';
import { ApiError } from '#/server/platform/http/problem';
import { ZodPipe } from '#/server/platform/http/validation';
import { addressLookupSchema } from '#/shared/http/contracts';
import {
  addressSuggestSchema,
  type PlanContextResponse,
} from '#/shared/plan/contracts';
import { getPlanActivityCatalog } from '#/shared/plan/helpers';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';
import { liveBatteryPercentForPlanContext } from './liveBatteryForContext';

async function requestAddress<T>(
  response: Response,
  load: (signal: AbortSignal) => Promise<T>,
) {
  // A parsed POST body has already finished reading when the client cancels.
  const controller = new AbortController();
  const abort = () => controller.abort();
  response.once('close', abort);
  if (response.destroyed) abort();
  try {
    return await load(controller.signal);
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === 'AbortError' || error.name === 'TimeoutError')
    ) {
      throw new ApiError(504, 'GATEWAY_TIMEOUT', 'Address search timed out.');
    }
    throw new ApiError(
      502,
      'BAD_GATEWAY',
      'Address search is temporarily unavailable.',
    );
  } finally {
    response.off('close', abort);
  }
}

@Controller('api')
class PlanningInputsController {
  @Get('planning-context')
  async context(
    @CurrentDriver() driver: Driver,
  ): Promise<PlanContextResponse<VehicleEnergyProfile | null>> {
    const vehicle = await getVehicle(driver.db, driver.userId);
    const liveBatteryPercent = await liveBatteryPercentForPlanContext({
      // Bridge the existing protected Fleet loader until it takes Driver directly.
      ctx: {
        ...driver,
        headers: new Headers(),
        getUserId: async () => driver.userId,
      },
      vehicle,
    });
    return {
      activities: getPlanActivityCatalog(),
      vehicleProfile: vehicle ? resolveEnergyProfile(vehicle) : null,
      liveBatteryPercent,
    };
  }

  @Post('address-suggestions')
  @HttpCode(200)
  suggest(
    @Body(new ZodPipe(addressSuggestSchema.strict())) input: z.infer<
      typeof addressSuggestSchema
    >,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (input.query.trim().length < 2) return [];
    return requestAddress(response, (signal) =>
      suggestAddressesViaMapbox({ ...input, signal }),
    );
  }

  @Post('address-lookups')
  @HttpCode(200)
  async lookup(
    @Body(new ZodPipe(addressLookupSchema)) input: z.infer<
      typeof addressLookupSchema
    >,
    @Res() response: Response,
  ) {
    const address = await requestAddress(response, (signal) =>
      'providerId' in input
        ? retrieveAddressViaMapbox({ ...input, signal })
        : reverseGeocodeViaMapbox({ ...input, signal }),
    );
    // Nest otherwise sends an empty response when there is no match.
    response.json(address);
  }
}

@Module({ controllers: [PlanningInputsController] })
export class PlanningInputsModule {}
