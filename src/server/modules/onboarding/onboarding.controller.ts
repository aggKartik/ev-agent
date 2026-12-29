import { Body, Controller, Put, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiError } from '#/server/common/errors/problem';
import { CurrentDriver, type Driver } from '#/server/common/http/driver';
import { ZodPipe } from '#/server/common/pipes/validation';
import { teslaAccessToApiError } from '#/server/modules/tesla/helpers/map-tesla-error';
import { TeslaAccessError } from '#/server/modules/tesla/tesla-access.error';
import { vehicleSelectionSchema } from '#/shared/http/contracts';
import { SelectVehicleCommand } from './commands/select-vehicle.command';
import { VehicleSelectionError } from './selection-error';

const VEHICLE_HREF = '/api/me/vehicle';

function mapVehicleHttpError(error: unknown): never {
  if (error instanceof VehicleSelectionError) {
    throw new ApiError(400, 'BAD_REQUEST', error.message);
  }
  if (error instanceof TeslaAccessError) {
    throw teslaAccessToApiError(error);
  }
  throw error;
}

@Controller('api/me')
export class OnboardingController {
  constructor(private readonly selectVehicle: SelectVehicleCommand) {}

  @Put('vehicle-selection')
  async selectVehicleRoute(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(vehicleSelectionSchema))
    input: { teslaVehicleId: string },
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      const selected = await this.selectVehicle.execute({
        userId: driver.userId,
        teslaVehicleId: input.teslaVehicleId,
      });
      if (selected.created) {
        response.status(201).set('Location', VEHICLE_HREF);
      }
      return {
        teslaVehicleId: selected.teslaVehicleId,
        vehicle: selected.vehicle,
        profile: selected.profile,
        links: {
          vehicle: { href: VEHICLE_HREF, method: 'GET' as const },
        },
      };
    } catch (error) {
      mapVehicleHttpError(error);
    }
  }
}
