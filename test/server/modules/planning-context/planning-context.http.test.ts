import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { Kysely } from 'kysely';
import { beforeEach, expect, it, vi } from 'vitest';
import { CommonModule } from '#/server/common/common.module';
import { PlanningContextModule } from '#/server/modules/planning-context/planning-context.module';
import { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import { getPlanActivityCatalog } from '#/shared/plan/helpers';
import {
  createNestHttpTestDriver,
  listenGuardedNestApp,
  registerNestHttpServer,
} from '#test/support/nestTestApp';

const mocks = vi.hoisted(() => ({
  getVehicle: vi.fn(),
  readFleet: vi.fn(),
}));

const driver = createNestHttpTestDriver();

@Module({
  imports: [CommonModule, PlanningContextModule],
})
class PlanningContextHttpTestModule {}

let url = '';
registerNestHttpServer(
  () =>
    listenGuardedNestApp({
      module: PlanningContextHttpTestModule,
      driver,
      configureBuilder: (builder) =>
        builder
          .overrideProvider(Kysely)
          .useValue({})
          .overrideProvider(GetVehicleQuery)
          .useValue({ execute: mocks.getVehicle })
          .overrideProvider(GetTeslaFleetQuery)
          .useValue({ execute: mocks.readFleet }),
    }),
  '/api',
  (server) => {
    url = server.url;
  },
);
beforeEach(() => vi.resetAllMocks());

it('returns activities without Fleet access for a driver without a saved vehicle', async () => {
  mocks.getVehicle.mockResolvedValue(null);
  const response = await fetch(`${url}/planning-context`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    activities: getPlanActivityCatalog(),
    vehicleProfile: null,
    liveBatteryPercent: null,
  });
  expect(mocks.getVehicle).toHaveBeenCalledWith({ userId: driver.userId });
  expect(mocks.readFleet).not.toHaveBeenCalled();
});

it('resolves saved overrides and uses the selected car’s usable charge when linked', async () => {
  mocks.getVehicle.mockResolvedValue({
    id: 1,
    userId: driver.userId,
    make: 'Tesla',
    model: '3',
    year: '2024',
    vin: null,
    teslaVehicleId: 'selected',
    targetArrivalSocPercent: 20,
    postChargeSocPercent: 80,
    overrideUsableRangeMiles: 224,
    overrideBatteryCapacityKwh: null,
    overrideConsumptionWhPerMile: null,
    overrideConnectorTypes: null,
  });
  const car = {
    id: 'other',
    vin: null,
    displayName: null,
    state: null,
    odometerMi: null,
    batteryLevel: 55,
    usableBatteryLevel: null,
    chargeLimitSoc: null,
    batteryRangeMi: null,
    latitude: null,
    longitude: null,
    gpsAsOf: null,
  };
  mocks.readFleet
    .mockResolvedValueOnce({
      vehicles: [car, { ...car, id: 'selected', usableBatteryLevel: 43 }],
      refreshedAt: '2026-05-17T12:00:00.000Z',
    })
    .mockRejectedValueOnce(new Error('Tesla account not linked.'));
  for (const liveBatteryPercent of [43, null]) {
    const response = await fetch(`${url}/planning-context`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      vehicleProfile: { usableRangeMiles: 224 },
      liveBatteryPercent,
    });
  }
});
