import type { Kysely } from 'kysely';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '#/server/common/database/types';
import type { TeslaVehicleSummary } from '#/server/integrations/tesla/fleet/fleet-api';
import { TeslaAccessError } from '#/server/modules/tesla/accessError';
import {
  getTeslaCurrentLocation,
  getTeslaVehiclePrefill,
  listTeslaVehicles,
  refreshTeslaVehicles,
} from '#/server/modules/tesla/fleetProcedures';

const mocks = vi.hoisted(() => ({
  getVehicle: vi.fn(),
  fleetExecute: vi.fn(),
}));

vi.mock('#/server/modules/vehicles/queries/get-vehicle.query', () => ({
  GetVehicleQuery: class {
    execute = mocks.getVehicle;
  },
}));

vi.mock('#/server/modules/tesla/queries/get-tesla-fleet.query', () => ({
  GetTeslaFleetQuery: class {
    execute = mocks.fleetExecute;
  },
}));

const vehicleOne: TeslaVehicleSummary = {
  id: 'vehicle-1',
  vin: '5YJ3E1EA7PF000001',
  displayName: 'Primary',
  state: 'online',
  odometerMi: null,
  batteryLevel: null,
  usableBatteryLevel: null,
  chargeLimitSoc: null,
  batteryRangeMi: null,
  latitude: 37.1,
  longitude: -122.1,
  gpsAsOf: '2026-05-17T12:00:00.000Z',
};

const vehicleTwo: TeslaVehicleSummary = {
  ...vehicleOne,
  id: 'vehicle-2',
  vin: '5YJ3E1EA7PF000002',
  displayName: 'Selected',
  latitude: 38.2,
  longitude: -121.2,
  gpsAsOf: '2026-05-17T12:05:00.000Z',
};

function snapshot(vehicles: TeslaVehicleSummary[]) {
  return {
    vehicles: vehicles.map((vehicle) => ({
      ...vehicle,
      onboardingIdentity: {
        id: vehicle.id,
        vin: vehicle.vin,
        displayName: vehicle.displayName,
        make: 'Tesla' as const,
        model: null,
        year: null,
      },
    })),
    refreshedAt: '2026-05-17T12:00:00.000Z',
  };
}

function ctx() {
  return {
    clerkUserId: 'clerk_123',
    db: {} as Kysely<Database>,
    getUserId: async () => 42,
    headers: new Headers(),
    userId: 42,
  };
}

describe('tesla fleet procedures', () => {
  beforeEach(() => {
    mocks.getVehicle.mockReset();
    mocks.fleetExecute.mockReset();

    mocks.getVehicle.mockResolvedValue(null);
    mocks.fleetExecute.mockResolvedValue(snapshot([vehicleOne, vehicleTwo]));
  });

  it('decorates vehicles for the client list', async () => {
    await expect(listTeslaVehicles(ctx())).resolves.toEqual([
      {
        ...vehicleOne,
        onboardingIdentity: expect.objectContaining({
          id: 'vehicle-1',
          make: 'Tesla',
        }),
      },
      {
        ...vehicleTwo,
        onboardingIdentity: expect.objectContaining({
          id: 'vehicle-2',
          make: 'Tesla',
        }),
      },
    ]);
  });

  it('reloads a fresh snapshot when refreshing vehicles', async () => {
    mocks.fleetExecute.mockResolvedValue({
      vehicles: [{ id: 'vehicle-1' }, { id: 'vehicle-2' }],
      refreshedAt: '2026-05-17T12:00:00.000Z',
    });

    await expect(refreshTeslaVehicles(ctx())).resolves.toMatchObject({
      vehicles: [{ id: 'vehicle-1' }, { id: 'vehicle-2' }],
      refreshedAt: expect.any(String),
    });

    expect(mocks.fleetExecute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 42, fresh: true }),
    );
  });

  it('returns null current location when Tesla is not linked', async () => {
    mocks.fleetExecute.mockRejectedValue(
      new TeslaAccessError('precondition_failed', 'Tesla account not linked.'),
    );

    await expect(getTeslaCurrentLocation(ctx())).resolves.toBeNull();
  });

  it('rethrows current location upstream errors', async () => {
    mocks.fleetExecute.mockRejectedValue(
      new TeslaAccessError('bad_gateway', 'Fleet API failed.'),
    );

    await expect(getTeslaCurrentLocation(ctx())).rejects.toMatchObject({
      code: 'bad_gateway',
    });
  });

  it('returns the selected vehicle current location', async () => {
    mocks.getVehicle.mockResolvedValue({
      teslaVehicleId: 'vehicle-2',
      vin: '5YJ3E1EA7PF000002',
    });

    await expect(getTeslaCurrentLocation(ctx())).resolves.toEqual({
      lat: 38.2,
      lng: -121.2,
      asOf: '2026-05-17T12:05:00.000Z',
    });
  });

  it('returns null current location when the selected vehicle has no GPS fix', async () => {
    mocks.fleetExecute.mockResolvedValue(
      snapshot([{ ...vehicleOne, latitude: null, longitude: -122.1 }]),
    );

    await expect(getTeslaCurrentLocation(ctx())).resolves.toBeNull();
  });

  it('reports vehicle prefill as unlinked for unlinked Tesla accounts', async () => {
    mocks.fleetExecute.mockRejectedValue(
      new TeslaAccessError('precondition_failed', 'Tesla account not linked.'),
    );

    await expect(getTeslaVehiclePrefill(ctx())).resolves.toEqual({
      linked: false,
    });
  });

  it('returns linked prefill with no vehicle when Fleet has no vehicles', async () => {
    mocks.fleetExecute.mockResolvedValue(snapshot([]));

    await expect(getTeslaVehiclePrefill(ctx())).resolves.toEqual({
      linked: true,
      vehicle: null,
    });
  });

  it('returns prefill for the selected vehicle', async () => {
    mocks.getVehicle.mockResolvedValue({
      teslaVehicleId: 'vehicle-2',
      vin: '5YJ3E1EA7PF000002',
    });

    await expect(getTeslaVehiclePrefill(ctx())).resolves.toMatchObject({
      linked: true,
      vehicle: {
        id: 'vehicle-2',
        vin: '5YJ3E1EA7PF000002',
        displayName: 'Selected',
        make: 'Tesla',
      },
    });
  });
});
