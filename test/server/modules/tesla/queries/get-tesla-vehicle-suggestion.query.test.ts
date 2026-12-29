import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeslaVehicleSummary } from '#/server/modules/tesla/clients/tesla-fleet.client';
import { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import { GetTeslaVehicleSuggestionQuery } from '#/server/modules/tesla/queries/get-tesla-vehicle-suggestion.query';
import { TeslaAccessError } from '#/server/modules/tesla/tesla-access.error';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';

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

function query() {
  const db = {} as never;
  return new GetTeslaVehicleSuggestionQuery(
    new GetTeslaFleetQuery(db, db, db),
    new GetVehicleQuery(db),
  );
}

describe('GetTeslaVehicleSuggestionQuery', () => {
  beforeEach(() => {
    mocks.getVehicle.mockReset();
    mocks.fleetExecute.mockReset();
    mocks.getVehicle.mockResolvedValue(null);
    mocks.fleetExecute.mockResolvedValue(snapshot([vehicleOne, vehicleTwo]));
  });

  it('reports vehicle prefill as unlinked for unlinked Tesla accounts', async () => {
    mocks.fleetExecute.mockRejectedValue(
      new TeslaAccessError('precondition_failed', 'Tesla account not linked.'),
    );

    await expect(query().execute({ userId: 42 })).resolves.toEqual({
      linked: false,
    });
  });

  it('returns linked prefill with no vehicle when Fleet has no vehicles', async () => {
    mocks.fleetExecute.mockResolvedValue(snapshot([]));

    await expect(query().execute({ userId: 42 })).resolves.toEqual({
      linked: true,
      vehicle: null,
    });
  });

  it('returns prefill for the selected vehicle', async () => {
    mocks.getVehicle.mockResolvedValue({
      teslaVehicleId: 'vehicle-2',
      vin: '5YJ3E1EA7PF000002',
    });

    await expect(query().execute({ userId: 42 })).resolves.toMatchObject({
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
