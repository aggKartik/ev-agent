import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { resolveEnergyProfile } from '#/server/capabilities/vehicles/domain/resolveEnergyProfile';
import { ApiError } from '#/server/common/errors/problem';
import { CurrentDriver, type Driver } from '#/server/common/http/driver';
import { ZodPipe } from '#/server/common/pipes/validation';
import { TeslaAccessError } from '#/server/modules/tesla/accessError';
import { teslaAccessToApiError } from '#/server/modules/tesla/mapTeslaError';
import {
  vehiclePatchSchema,
  vehicleSelectionSchema,
} from '#/shared/http/contracts';
import type { UpsertOverridesInput } from '#/shared/vehicles/contracts';
import { DeleteVehicleCommand } from './commands/delete-vehicle.command';
import { UpdateVehicleCommand } from './commands/update-vehicle.command';
import { GetVehicleQuery } from './queries/get-vehicle.query';
import { VehicleSelectionError } from './selectionError';
import { selectVehicleFromTesla } from './selectVehicle';

const VEHICLE_HREF = '/api/me/vehicle';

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

  @Put('vehicle-selection')
  async selectVehicle(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(vehicleSelectionSchema))
    input: { teslaVehicleId: string },
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      const selected = await selectVehicleFromTesla(
        { db: driver.db, userId: driver.userId },
        input.teslaVehicleId,
      );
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
