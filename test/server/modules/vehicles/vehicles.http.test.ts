import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { Kysely } from 'kysely';
import { beforeEach, expect, it, vi } from 'vitest';
import { CommonModule } from '#/server/common/common.module';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import { OnboardingModule } from '#/server/modules/onboarding/onboarding.module';
import { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import { TeslaAccessError } from '#/server/modules/tesla/tesla-access.error';
import { TeslaFleetCache } from '#/server/modules/tesla/tesla-fleet.cache';
import { DeleteVehicleCommand } from '#/server/modules/vehicles/commands/delete-vehicle.command';
import { SaveVehicleIdentityCommand } from '#/server/modules/vehicles/commands/save-vehicle-identity.command';
import { UpdateVehicleCommand } from '#/server/modules/vehicles/commands/update-vehicle.command';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import { HasVehicleQuery } from '#/server/modules/vehicles/queries/has-vehicle.query';
import { VehiclesModule } from '#/server/modules/vehicles/vehicles.module';
import {
  createNestHttpTestDriver,
  listenGuardedNestApp,
  registerNestHttpServer,
} from '#test/support/nestTestApp';

const mocks = vi.hoisted(() => ({
  getVehicle: vi.fn(),
  updateVehicle: vi.fn(),
  deleteVehicle: vi.fn(),
  completeOnboardingAtomic: vi.fn(),
  readFleet: vi.fn(),
}));

const driver = createNestHttpTestDriver();

const savedVehicle = {
  id: 1,
  userId: 42,
  make: 'Tesla',
  model: 'Model Y',
  year: '2020',
  vin: '5YJYGDEE0LF000000',
  teslaVehicleId: '99',
  targetArrivalSocPercent: 15,
  postChargeSocPercent: 85,
  overrideUsableRangeMiles: 210,
  overrideBatteryCapacityKwh: null,
  overrideConsumptionWhPerMile: null,
  overrideConnectorTypes: null,
};

const fleetCar = {
  id: '99',
  vin: '5YJYGDEE0LF000000',
  displayName: 'Roadtrip',
  state: 'online',
  odometerMi: null,
  batteryLevel: null,
  usableBatteryLevel: null,
  chargeLimitSoc: null,
  batteryRangeMi: null,
  latitude: null,
  longitude: null,
  gpsAsOf: null,
};

@Module({
  imports: [CommonModule, VehiclesModule, OnboardingModule],
})
class VehicleHttpTestModule {}

let url = '';
registerNestHttpServer(
  () =>
    listenGuardedNestApp({
      driver,
      module: VehicleHttpTestModule,
      configureBuilder: (builder) =>
        builder
          .overrideProvider(Kysely)
          .useValue({})
          .overrideProvider(GetVehicleQuery)
          .useValue({ execute: mocks.getVehicle })
          .overrideProvider(HasVehicleQuery)
          .useValue({ execute: vi.fn() })
          .overrideProvider(UpdateVehicleCommand)
          .useValue({ execute: mocks.updateVehicle })
          .overrideProvider(DeleteVehicleCommand)
          .useValue({ execute: mocks.deleteVehicle })
          .overrideProvider(SaveVehicleIdentityCommand)
          .useValue({ execute: mocks.completeOnboardingAtomic })
          .overrideProvider(GetTeslaFleetQuery)
          .useValue({
            execute: async () => {
              const vehicles = await mocks.readFleet();
              return {
                vehicles,
                refreshedAt: '2026-05-17T12:00:00.000Z',
              };
            },
          })
          .overrideProvider(OAuthTokenService)
          .useValue({ getFreshAccessToken: vi.fn() })
          .overrideProvider(GetConnectionStatusQuery)
          .useValue({ execute: vi.fn() })
          .overrideProvider(TeslaFleetCache)
          .useValue({}),
    }),
  '/api/me',
  (server) => {
    url = server.url;
  },
);

beforeEach(() => {
  driver.userId = 42;
  driver.clerkUserId = 'driver-a';
  vi.resetAllMocks();
  mocks.getVehicle.mockResolvedValue(savedVehicle);
  mocks.readFleet.mockResolvedValue([fleetCar]);
  mocks.completeOnboardingAtomic.mockResolvedValue({
    vehicle: savedVehicle,
    created: true,
  });
  mocks.updateVehicle.mockResolvedValue(savedVehicle);
  mocks.deleteVehicle.mockResolvedValue(undefined);
});

it('returns the saved vehicle and resolved energy profile for the current driver', async () => {
  const response = await fetch(`${url}/vehicle`);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    vehicle: { teslaVehicleId: '99', userId: 42 },
    profile: { identity: { teslaVehicleId: '99' }, usableRangeMiles: 210 },
  });
  expect(mocks.getVehicle).toHaveBeenCalledWith({ userId: 42 });
});

it('maps a missing vehicle to 404', async () => {
  mocks.getVehicle.mockResolvedValue(null);
  const response = await fetch(`${url}/vehicle`);
  expect(response.status).toBe(404);
  expect(response.headers.get('content-type')).toContain(
    'application/problem+json',
  );
});

it('reads only the injected driver id', async () => {
  driver.userId = 7;
  mocks.getVehicle.mockResolvedValue({ ...savedVehicle, userId: 7 });
  const response = await fetch(`${url}/vehicle`);
  expect(response.status).toBe(200);
  expect(mocks.getVehicle).toHaveBeenCalledWith({ userId: 7 });
  expect(mocks.getVehicle).not.toHaveBeenCalledWith({ userId: 42 });
});

it('creates a vehicle selection with 201 and Location', async () => {
  const response = await fetch(`${url}/vehicle-selection`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teslaVehicleId: '99' }),
  });
  expect(response.status).toBe(201);
  expect(response.headers.get('location')).toBe('/api/me/vehicle');
  expect(await response.json()).toMatchObject({
    teslaVehicleId: '99',
    links: { vehicle: { href: '/api/me/vehicle', method: 'GET' } },
  });
  expect(mocks.completeOnboardingAtomic).toHaveBeenCalledWith({
    userId: 42,
    input: expect.objectContaining({ teslaVehicleId: '99', model: 'Model Y' }),
  });
});

it('replaces a vehicle selection with 200 and keeps stored preferences', async () => {
  mocks.completeOnboardingAtomic.mockResolvedValue({
    vehicle: savedVehicle,
    created: false,
  });
  const response = await fetch(`${url}/vehicle-selection`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teslaVehicleId: '99' }),
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    vehicle: {
      targetArrivalSocPercent: 15,
      postChargeSocPercent: 85,
      overrideUsableRangeMiles: 210,
    },
    profile: {
      preferences: { targetArrivalSocPercent: 15, postChargeSocPercent: 85 },
      usableRangeMiles: 210,
    },
  });
  expect(mocks.deleteVehicle).not.toHaveBeenCalled();
  expect(mocks.updateVehicle).not.toHaveBeenCalled();
});

it('serializes concurrent first-time selections so only one create wins', async () => {
  let createdCount = 0;
  let chain = Promise.resolve();
  mocks.completeOnboardingAtomic.mockImplementation(async () => {
    const run = chain.then(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const created = createdCount === 0;
      if (created) createdCount += 1;
      return { vehicle: savedVehicle, created };
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  });

  const put = () =>
    fetch(`${url}/vehicle-selection`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teslaVehicleId: '99' }),
    });

  const [first, second] = await Promise.all([put(), put()]);
  const statuses = [first.status, second.status].sort();
  expect(statuses).toEqual([200, 201]);
  expect(createdCount).toBe(1);
});

it('rejects a vehicle that is not on the linked fleet', async () => {
  const response = await fetch(`${url}/vehicle-selection`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teslaVehicleId: 'missing' }),
  });
  expect(response.status).toBe(400);
  expect(mocks.completeOnboardingAtomic).not.toHaveBeenCalled();
});

it('maps an unlinked Tesla account on selection', async () => {
  mocks.readFleet.mockRejectedValue(
    new TeslaAccessError('precondition_failed', 'Tesla account not linked.'),
  );
  const response = await fetch(`${url}/vehicle-selection`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teslaVehicleId: '99' }),
  });
  expect(response.status).toBe(412);
});

it('merge-patches overrides, including null removal, and rejects unknown fields', async () => {
  const patched = {
    ...savedVehicle,
    overrideUsableRangeMiles: null,
    targetArrivalSocPercent: 18,
  };
  mocks.updateVehicle.mockResolvedValue(patched);

  const ok = await fetch(`${url}/vehicle`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/merge-patch+json' },
    body: JSON.stringify({
      overrides: { usableRangeMiles: null },
      preferences: { targetArrivalSocPercent: 18 },
    }),
  });
  expect(ok.status).toBe(200);
  expect(await ok.json()).toMatchObject({
    vehicle: { overrideUsableRangeMiles: null, targetArrivalSocPercent: 18 },
  });
  expect(mocks.updateVehicle).toHaveBeenCalledWith({
    userId: 42,
    input: {
      overrides: { usableRangeMiles: null },
      preferences: { targetArrivalSocPercent: 18 },
    },
  });

  const unknown = await fetch(`${url}/vehicle`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/merge-patch+json' },
    body: JSON.stringify({ owner: 'eve' }),
  });
  expect(unknown.status).toBe(422);
});

it('returns 404 when patching a missing vehicle', async () => {
  mocks.getVehicle.mockResolvedValue(null);
  const response = await fetch(`${url}/vehicle`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/merge-patch+json' },
    body: JSON.stringify({ preferences: { targetArrivalSocPercent: 18 } }),
  });
  expect(response.status).toBe(404);
  expect(mocks.updateVehicle).not.toHaveBeenCalled();
});

it('deletes the current driver vehicle with an empty 204', async () => {
  const response = await fetch(`${url}/vehicle`, { method: 'DELETE' });
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
  expect(mocks.deleteVehicle).toHaveBeenCalledWith({ userId: 42 });
  expect(mocks.completeOnboardingAtomic).not.toHaveBeenCalled();
});
