import 'reflect-metadata';
import { beforeEach, expect, it, vi } from 'vitest';
import { TeslaAccessError } from '#/server/modules/tesla/accessError';
import { TeslaModule } from '#/server/modules/tesla/tesla.module';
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
}));

vi.mock('#/server/modules/tesla/sendItinerary/capability', () => ({
  getSendItineraryCapability: mocks.capability,
}));
vi.mock('#/server/modules/tesla/sendItinerary/service', () => ({
  sendItineraryToTesla: mocks.sendItinerary,
}));
vi.mock('#/server/integrations/tesla/commands/navigation', () => ({
  sendTeslaNavigationWaypoints: mocks.sendWaypoints,
}));
vi.mock('#/server/modules/tesla/fleetReader', () => ({
  readTeslaFleetSnapshot: mocks.readSnapshot,
  readTeslaFleetForDriver: mocks.readFleet,
}));
vi.mock('#/server/capabilities/vehicles/store', () => ({
  getVehicle: mocks.getVehicle,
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

let url = '';
registerNestHttpServer(
  () => listenGuardedNestApp({ module: TeslaModule, driver }),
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
