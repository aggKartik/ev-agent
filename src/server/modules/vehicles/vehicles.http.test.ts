import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { TeslaAccessError } from '#/server/modules/tesla/accessError';
import { configureHttp } from '#/server/platform/http/configure';
import type { Driver, DriverRequest } from '#/server/platform/http/driver';
import { VehiclesModule } from './vehicles.module';

const mocks = vi.hoisted(() => ({
  getVehicle: vi.fn(),
  upsertOverrides: vi.fn(),
  deleteVehicle: vi.fn(),
  completeOnboardingAtomic: vi.fn(),
  readFleet: vi.fn(),
}));

vi.mock('#/server/capabilities/vehicles/store', () => ({
  getVehicle: mocks.getVehicle,
  upsertOverrides: mocks.upsertOverrides,
  deleteVehicle: mocks.deleteVehicle,
  completeOnboardingAtomic: mocks.completeOnboardingAtomic,
}));

vi.mock('#/server/modules/tesla/fleetReader', () => ({
  readTeslaFleetForDriver: mocks.readFleet,
}));

const driver: Driver = {
  userId: 42,
  clerkUserId: 'driver-a',
  db: {} as Driver['db'],
};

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

async function createServer() {
  const module = await Test.createTestingModule({
    imports: [VehiclesModule],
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
  url = `${await app.getUrl()}/api/me`;
});

afterAll(async () => {
  await app?.close();
});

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
  mocks.upsertOverrides.mockResolvedValue(savedVehicle);
  mocks.deleteVehicle.mockResolvedValue(undefined);
});

it('returns the saved vehicle and resolved energy profile for the current driver', async () => {
  const response = await fetch(`${url}/vehicle`);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    vehicle: { teslaVehicleId: '99', userId: 42 },
    profile: { identity: { teslaVehicleId: '99' }, usableRangeMiles: 210 },
  });
  expect(mocks.getVehicle).toHaveBeenCalledWith(driver.db, 42);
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
  expect(mocks.getVehicle).toHaveBeenCalledWith(driver.db, 7);
  expect(mocks.getVehicle).not.toHaveBeenCalledWith(driver.db, 42);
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
  expect(mocks.completeOnboardingAtomic).toHaveBeenCalledWith(
    driver.db,
    42,
    expect.objectContaining({ teslaVehicleId: '99', model: 'Model Y' }),
  );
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
  expect(mocks.upsertOverrides).not.toHaveBeenCalled();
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
  mocks.upsertOverrides.mockResolvedValue(patched);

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
  expect(mocks.upsertOverrides).toHaveBeenCalledWith(driver.db, 42, {
    overrides: { usableRangeMiles: null },
    preferences: { targetArrivalSocPercent: 18 },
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
  expect(mocks.upsertOverrides).not.toHaveBeenCalled();
});

it('deletes the current driver vehicle with an empty 204', async () => {
  const response = await fetch(`${url}/vehicle`, { method: 'DELETE' });
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
  expect(mocks.deleteVehicle).toHaveBeenCalledWith(driver.db, 42);
  expect(mocks.completeOnboardingAtomic).not.toHaveBeenCalled();
});
