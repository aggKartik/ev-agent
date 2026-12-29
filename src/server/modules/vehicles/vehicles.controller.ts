import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { resolveEnergyProfile } from '#/server/capabilities/vehicles/domain/resolveEnergyProfile';
import { ApiError } from '#/server/common/errors/problem';
import { CurrentDriver, type Driver } from '#/server/common/http/driver';
import { ZodPipe } from '#/server/common/pipes/validation';
import { vehiclePatchSchema } from '#/shared/http/contracts';
import type { UpsertOverridesInput } from '#/shared/vehicles/contracts';
import { DeleteVehicleCommand } from './commands/delete-vehicle.command';
import { UpdateVehicleCommand } from './commands/update-vehicle.command';
import { GetVehicleQuery } from './queries/get-vehicle.query';

function mergePatchFromRawBody(
  parsed: ReturnType<typeof vehiclePatchSchema.parse>,
  raw: unknown,
): UpsertOverridesInput {
  const body =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawPreferences =
    body.preferences && typeof body.preferences === 'object'
      ? (body.preferences as Record<string, unknown>)
      : undefined;

  return {
    overrides: parsed.overrides,
    preferences:
      parsed.preferences && rawPreferences
        ? {
            ...('targetArrivalSocPercent' in rawPreferences
              ? {
                  targetArrivalSocPercent:
                    parsed.preferences.targetArrivalSocPercent,
                }
              : {}),
            ...('postChargeSocPercent' in rawPreferences
              ? {
                  postChargeSocPercent: parsed.preferences.postChargeSocPercent,
                }
              : {}),
          }
        : parsed.preferences,
  };
}

@Controller('api/me')
export class VehicleController {
  constructor(
    private readonly getVehicleQuery: GetVehicleQuery,
    private readonly updateVehicleCommand: UpdateVehicleCommand,
    private readonly deleteVehicleCommand: DeleteVehicleCommand,
  ) {}

  @Get('vehicle')
  async getVehicle(@CurrentDriver() driver: Driver) {
    const vehicle = await this.getVehicleQuery.execute({
      userId: driver.userId,
    });
    if (!vehicle) {
      throw new ApiError(404, 'VEHICLE_NOT_FOUND', 'No vehicle is saved.');
    }
    return { vehicle, profile: resolveEnergyProfile(vehicle) };
  }

  @Patch('vehicle')
  async patchVehicle(
    @CurrentDriver() driver: Driver,
    @Req() request: Request,
    @Body(new ZodPipe(vehiclePatchSchema))
    input: ReturnType<typeof vehiclePatchSchema.parse>,
  ) {
    const existing = await this.getVehicleQuery.execute({
      userId: driver.userId,
    });
    if (!existing) {
      throw new ApiError(404, 'VEHICLE_NOT_FOUND', 'No vehicle is saved.');
    }
    const vehicle = await this.updateVehicleCommand.execute({
      userId: driver.userId,
      input: mergePatchFromRawBody(input, request.body),
    });
    if (!vehicle) {
      throw new ApiError(404, 'VEHICLE_NOT_FOUND', 'No vehicle is saved.');
    }
    return { vehicle, profile: resolveEnergyProfile(vehicle) };
  }

  @Delete('vehicle')
  @HttpCode(204)
  async deleteVehicle(@CurrentDriver() driver: Driver) {
    await this.deleteVehicleCommand.execute({ userId: driver.userId });
  }
}
