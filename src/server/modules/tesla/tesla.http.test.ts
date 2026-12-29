import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { configureHttp } from '#/server/platform/http/configure';
import type { Driver, DriverRequest } from '#/server/platform/http/driver';
import { makePlanResult } from '#/shared/plan/testFactories';
import { TeslaAccessError } from './accessError';
import { TeslaModule } from './tesla.module';

const mocks = vi.hoisted(() => ({
  getVehicle: vi.fn(),
  readFleet: vi.fn(),
  readSnapshot: vi.fn(),
  sendItinerary: vi.fn(),
  sendWaypoints: vi.fn(),
  capability: vi.fn(),
}));

vi.mock('#/server/capabilities/vehicles/store', () => ({
  getVehicle: mocks.getVehicle,
}));

vi.mock('./fleetReader', () => ({
  readTeslaFleetForDriver: mocks.readFleet,
  readTeslaFleetSnapshot: mocks.readSnapshot,
}));

vi.mock('./sendItinerary/service', () => ({
  sendItineraryToTesla: mocks.sendItinerary,
}));

vi.mock('#/server/integrations/tesla/commands/navigation', () => ({
  sendTeslaNavigationWaypoints: mocks.sendWaypoints,
}));

vi.mock('./sendItinerary/capability', () => ({
  getSendItineraryCapability: mocks.capability,
}));

const driver: Driver = {
  userId: 42,
  clerkUserId: 'driver-a',
  db: {} as Driver['db'],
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

async function createServer() {
  const module = await Test.createTestingModule({
    imports: [TeslaModule],
  }).compile();
  const app = module.createNestApplication({ bodyParser: false });
  configureHttp(app);
  // biome-ignore lint/correctness/useHookAtTopLevel: Nest application configuration
  app.useGlobalGuards({
    canActivate(context) {
      context.switchToHttp().getRequest<DriverRequest>().driver = driver;
      return true;
    },
  });
  await app.listen(0, '127.0.0.1');
  return app;
}

let app: Awaited<ReturnType<typeof createServer>>;
let url: string;

beforeAll(async () => {
  app = await createServer();
  url = `${await app.getUrl()}/api/me/tesla`;
});

afterAll(async () => {
  await app?.close();
});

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
  mocks.capability.mockReturnValue({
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
  expect(mocks.readSnapshot).toHaveBeenCalledWith(
    { db: driver.db, userId: 42 },
    { fresh: false },
  );
  expect(mocks.sendWaypoints).not.toHaveBeenCalled();
  expect(mocks.sendItinerary).not.toHaveBeenCalled();
});

it('reloads Tesla when fresh is the exact string true', async () => {
  const response = await fetch(`${url}/vehicles?fresh=true`);
  expect(response.status).toBe(200);
  expect(mocks.readSnapshot).toHaveBeenCalledWith(
    { db: driver.db, userId: 42 },
    { fresh: true },
  );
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
  expect(mocks.readSnapshot).toHaveBeenCalledWith(
    { db: driver.db, userId: 7 },
    { fresh: false },
  );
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
  mocks.capability.mockReturnValue({ available: true, reason: null });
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
  expect(mocks.sendItinerary).toHaveBeenCalledWith(
    expect.objectContaining({ userId: 42 }),
    { result, vehicleId: '99' },
  );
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
