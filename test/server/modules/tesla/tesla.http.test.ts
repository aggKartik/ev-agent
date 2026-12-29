import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { Kysely } from 'kysely';
import { beforeEach, expect, it, vi } from 'vitest';
import { CommonModule } from '#/server/common/common.module';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import { SendItineraryCommand } from '#/server/modules/tesla/commands/send-itinerary.command';
import { GetNavigationCapabilityQuery } from '#/server/modules/tesla/queries/get-navigation-capability.query';
import { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import { GetTeslaLocationQuery } from '#/server/modules/tesla/queries/get-tesla-location.query';
import { GetTeslaVehicleSuggestionQuery } from '#/server/modules/tesla/queries/get-tesla-vehicle-suggestion.query';
import { TeslaModule } from '#/server/modules/tesla/tesla.module';
import { TeslaAccessError } from '#/server/modules/tesla/tesla-access.error';
import { TeslaFleetCache } from '#/server/modules/tesla/tesla-fleet.cache';
import { DeleteVehicleCommand } from '#/server/modules/vehicles/commands/delete-vehicle.command';
import { SaveVehicleIdentityCommand } from '#/server/modules/vehicles/commands/save-vehicle-identity.command';
import { UpdateVehicleCommand } from '#/server/modules/vehicles/commands/update-vehicle.command';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import { HasVehicleQuery } from '#/server/modules/vehicles/queries/has-vehicle.query';
import {
  createNestHttpTestDriver,
  listenGuardedNestApp,
  registerNestHttpServer,
} from '#test/support/nestTestApp';
import { makePlanResult } from '#test/support/testFactories';

const mocks = vi.hoisted(() => ({
  capability: vi.fn(),
  getVehicle: vi.fn(),
  readFleet: vi.fn(),
  readSnapshot: vi.fn(),
  sendItinerary: vi.fn(),
  sendWaypoints: vi.fn(),
  location: vi.fn(),
  suggestion: vi.fn(),
}));

vi.mock('#/server/modules/tesla/clients/tesla-navigation.client', () => ({
  sendTeslaNavigationWaypoints: mocks.sendWaypoints,
}));

const driver = createNestHttpTestDriver();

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
  latitude: 37.1,
  longitude: -122.1,
  gpsAsOf: '2026-05-17T12:00:00.000Z',
  onboardingIdentity: {
    id: '99',
    vin: '5YJYGDEE0LF000000',
    displayName: 'Roadtrip',
    make: 'Tesla' as const,
    model: 'Model Y',
    year: '2020',
  },
};

@Module({
  imports: [CommonModule, TeslaModule],
})
class TeslaHttpTestModule {}

let url = '';
registerNestHttpServer(
  () =>
    listenGuardedNestApp({
      module: TeslaHttpTestModule,
      driver,
      configureBuilder: (builder) =>
        builder
          .overrideProvider(Kysely)
          .useValue({})
          .overrideProvider(GetTeslaFleetQuery)
          .useValue({ execute: mocks.readSnapshot })
          .overrideProvider(GetTeslaLocationQuery)
          .useValue({ execute: mocks.location })
          .overrideProvider(GetTeslaVehicleSuggestionQuery)
          .useValue({ execute: mocks.suggestion })
          .overrideProvider(GetNavigationCapabilityQuery)
          .useValue({ execute: mocks.capability })
          .overrideProvider(SendItineraryCommand)
          .useValue({ execute: mocks.sendItinerary })
          .overrideProvider(GetVehicleQuery)
          .useValue({ execute: mocks.getVehicle })
          .overrideProvider(HasVehicleQuery)
          .useValue({ execute: vi.fn() })
          .overrideProvider(UpdateVehicleCommand)
          .useValue({ execute: vi.fn() })
          .overrideProvider(DeleteVehicleCommand)
          .useValue({ execute: vi.fn() })
          .overrideProvider(SaveVehicleIdentityCommand)
          .useValue({ execute: vi.fn() })
          .overrideProvider(OAuthTokenService)
          .useValue({ getFreshAccessToken: vi.fn() })
          .overrideProvider(GetConnectionStatusQuery)
          .useValue({ execute: vi.fn() })
          .overrideProvider(TeslaFleetCache)
          .useValue({}),
    }),
  '/api/me/tesla',
  (server) => {
    url = server.url;
  },
);

beforeEach(() => {
  driver.userId = 42;
  vi.resetAllMocks();
  mocks.getVehicle.mockResolvedValue({
    teslaVehicleId: '99',
    vin: '5YJYGDEE0LF000000',
  });
  mocks.readFleet.mockResolvedValue([fleetCar]);
  mocks.readSnapshot.mockResolvedValue({
    vehicles: [fleetCar],
    refreshedAt: '2026-05-17T12:00:00.000Z',
  });
  mocks.location.mockImplementation(async () => {
    const vehicles = await mocks.readFleet();
    const car = vehicles[0];
    if (!car || car.latitude == null || car.longitude == null) return null;
    return { lat: car.latitude, lng: car.longitude, asOf: car.gpsAsOf };
  });
  mocks.suggestion.mockResolvedValue({
    linked: true,
    vehicle: { id: '99', make: 'Tesla' },
  });
  mocks.capability.mockResolvedValue({
    available: false,
    reason:
      'Send to Tesla is disabled until this deployment verifies command proxy support for navigation waypoints.',
  });
  mocks.sendItinerary.mockResolvedValue({
    sent: true,
    vehicleDisplayName: 'Roadtrip',
    vinSuffix: '000000',
    stopCount: 2,
    command: 'navigation_waypoints_request',
  });
});

it('returns a cached fleet snapshot for the current driver without commanding the car', async () => {
  const response = await fetch(`${url}/vehicles`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    vehicles: [fleetCar],
    refreshedAt: '2026-05-17T12:00:00.000Z',
  });
  expect(mocks.readSnapshot).toHaveBeenCalledWith({
    userId: 42,
    fresh: false,
  });
  expect(mocks.sendWaypoints).not.toHaveBeenCalled();
  expect(mocks.sendItinerary).not.toHaveBeenCalled();
});

it('reloads Tesla when fresh is the exact string true', async () => {
  const response = await fetch(`${url}/vehicles?fresh=true`);
  expect(response.status).toBe(200);
  expect(mocks.readSnapshot).toHaveBeenCalledWith({
    userId: 42,
    fresh: true,
  });
  expect(mocks.sendWaypoints).not.toHaveBeenCalled();
});

it('rejects a non-boolean fresh query string', async () => {
  const response = await fetch(`${url}/vehicles?fresh=1`);
  expect(response.status).toBe(422);
  expect(mocks.readSnapshot).not.toHaveBeenCalled();
});

it('scopes fleet reads to the injected driver', async () => {
  driver.userId = 7;
  await fetch(`${url}/vehicles`);
  expect(mocks.readSnapshot).toHaveBeenCalledWith({
    userId: 7,
    fresh: false,
  });
});

it('maps an unlinked fleet read', async () => {
  mocks.readSnapshot.mockRejectedValue(
    new TeslaAccessError('precondition_failed', 'Tesla account not linked.'),
  );
  const response = await fetch(`${url}/vehicles`);
  expect(response.status).toBe(412);
});

it('returns the latest vehicle location or null', async () => {
  const located = await fetch(`${url}/vehicle-location`);
  expect(located.status).toBe(200);
  expect(await located.json()).toEqual({
    lat: 37.1,
    lng: -122.1,
    asOf: '2026-05-17T12:00:00.000Z',
  });

  mocks.readFleet.mockResolvedValue([
    { ...fleetCar, latitude: null, longitude: null },
  ]);
  const missing = await fetch(`${url}/vehicle-location`);
  expect(missing.status).toBe(200);
  expect(await missing.json()).toBeNull();
});

it('returns linked state and a suggested vehicle', async () => {
  const response = await fetch(`${url}/vehicle-suggestion`);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    linked: true,
    vehicle: { id: '99', make: 'Tesla' },
  });
});

it('reports navigation as disabled by default', async () => {
  const response = await fetch(`${url}/navigation-capabilities`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    available: false,
    reason:
      'Send to Tesla is disabled until this deployment verifies command proxy support for navigation waypoints.',
  });
});

it('returns a confirmed command receipt when navigation succeeds', async () => {
  mocks.capability.mockResolvedValue({ available: true, reason: null });
  const result = makePlanResult();
  const response = await fetch(`${url}/navigation-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ result, vehicleId: '99' }),
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    sent: true,
    command: 'navigation_waypoints_request',
  });
  expect(mocks.sendItinerary).toHaveBeenCalledTimes(1);
  expect(mocks.sendItinerary).toHaveBeenCalledWith({
    userId: 42,
    input: { result, vehicleId: '99' },
  });
});

it('maps a mocked command failure without retrying', async () => {
  mocks.sendItinerary.mockRejectedValue(
    new TeslaAccessError('bad_gateway', 'Vehicle is offline.'),
  );
  const response = await fetch(`${url}/navigation-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ result: makePlanResult() }),
  });
  expect(response.status).toBe(502);
  expect(mocks.sendItinerary).toHaveBeenCalledTimes(1);
});

it('rejects navigation while the capability is disabled', async () => {
  mocks.sendItinerary.mockRejectedValue(
    new TeslaAccessError(
      'precondition_failed',
      'Send to Tesla is disabled until this deployment verifies command proxy support for navigation waypoints.',
    ),
  );
  const response = await fetch(`${url}/navigation-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ result: makePlanResult() }),
  });
  expect(response.status).toBe(412);
  expect(mocks.sendWaypoints).not.toHaveBeenCalled();
});
