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
import {
  deleteVehicle,
  getVehicle,
  upsertOverrides,
} from '#/server/capabilities/vehicles/store';
import { TeslaAccessError } from '#/server/modules/tesla/accessError';
import { teslaAccessToApiError } from '#/server/modules/tesla/mapTeslaError';
import { CurrentDriver, type Driver } from '#/server/platform/http/driver';
import { ApiError } from '#/server/platform/http/problem';
import { ZodPipe } from '#/server/platform/http/validation';
import { vehiclePatchSchema } from '#/shared/http/contracts';
import {
  completeOnboardingFromTeslaInputSchema,
  type UpsertOverridesInput,
} from '#/shared/vehicles/contracts';
import { VehicleSelectionError } from './selectionError';
import { selectVehicleFromTesla } from './selectVehicle';

const VEHICLE_HREF = '/api/me/vehicle';

const vehicleSelectionBodySchema =
  completeOnboardingFromTeslaInputSchema.strict();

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
  @Get('vehicle')
  async getVehicle(@CurrentDriver() driver: Driver) {
    const vehicle = await getVehicle(driver.db, driver.userId);
    if (!vehicle) {
      throw new ApiError(404, 'VEHICLE_NOT_FOUND', 'No vehicle is saved.');
    }
    return { vehicle, profile: resolveEnergyProfile(vehicle) };
  }

  @Put('vehicle-selection')
  async selectVehicle(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(vehicleSelectionBodySchema))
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
    const existing = await getVehicle(driver.db, driver.userId);
    if (!existing) {
      throw new ApiError(404, 'VEHICLE_NOT_FOUND', 'No vehicle is saved.');
    }
    const vehicle = await upsertOverrides(
      driver.db,
      driver.userId,
      mergePatchFromRawBody(input, request.body),
    );
    if (!vehicle) {
      throw new ApiError(404, 'VEHICLE_NOT_FOUND', 'No vehicle is saved.');
    }
    return { vehicle, profile: resolveEnergyProfile(vehicle) };
  }

  @Delete('vehicle')
  @HttpCode(204)
  async deleteVehicle(@CurrentDriver() driver: Driver) {
    await deleteVehicle(driver.db, driver.userId);
  }
}
