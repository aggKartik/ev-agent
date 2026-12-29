import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  retrieveAddressViaMapbox,
  reverseGeocodeViaMapbox,
} from '#/server/capabilities/addresses/adapters/mapbox/retrieve';
import { suggestAddressesViaMapbox } from '#/server/capabilities/addresses/adapters/mapbox/suggest';
import { getVehicle } from '#/server/capabilities/vehicles/store';
import { configureHttp } from '#/server/platform/http/configure';
import type { Driver, DriverRequest } from '#/server/platform/http/driver';
import { getPlanActivityCatalog } from '#/shared/plan/helpers';
import {
  PLANNING_FLEET_READER,
  type PlanningFleetReader,
} from './liveBatteryForContext';
import { PlanningInputsModule } from './planning-inputs.module';

vi.mock('#/server/capabilities/addresses/adapters/mapbox/retrieve', () => ({
  retrieveAddressViaMapbox: vi.fn(),
  reverseGeocodeViaMapbox: vi.fn(),
}));
vi.mock('#/server/capabilities/addresses/adapters/mapbox/suggest', () => ({
  suggestAddressesViaMapbox: vi.fn(),
}));
vi.mock('#/server/capabilities/vehicles/store', () => ({
  getVehicle: vi.fn(),
}));

const driver = { userId: 42, clerkUserId: 'driver', db: {} as Driver['db'] };
const coordinate = { lat: 40, lng: -74 };
const sessionToken = 'test-session';
const suggestion = {
  primary: 'Park',
  secondary: 'Town',
  providerId: 'park-id',
};
const address = {
  primary: 'Park',
  secondary: 'Town',
  full: 'Park, Town',
  coordinate,
};
const loadFleet = vi.fn<PlanningFleetReader>();

async function createServer() {
  // biome-ignore lint/correctness/useHookAtTopLevel: Nest testing module builder
  const module = await Test.createTestingModule({
    imports: [PlanningInputsModule],
  })
    .overrideProvider(PLANNING_FLEET_READER)
    .useValue(loadFleet)
    .compile();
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
  url = `${await app.getUrl()}/api`;
});
afterAll(async () => {
  await app?.close();
});
beforeEach(() => vi.resetAllMocks());

function post(path: string, body: unknown, signal?: AbortSignal) {
  return fetch(`${url}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
}

it('returns activities without Fleet access for a driver without a saved vehicle', async () => {
  vi.mocked(getVehicle).mockResolvedValue(null);
  const response = await fetch(`${url}/planning-context`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    activities: getPlanActivityCatalog(),
    vehicleProfile: null,
    liveBatteryPercent: null,
  });
  expect(getVehicle).toHaveBeenCalledWith(driver.db, driver.userId);
  expect(loadFleet).not.toHaveBeenCalled();
});

it('resolves saved overrides and uses the selected car’s usable charge when linked', async () => {
  vi.mocked(getVehicle).mockResolvedValue({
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
  loadFleet
    .mockResolvedValueOnce([
      car,
      { ...car, id: 'selected', usableBatteryLevel: 43 },
    ])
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

it('skips short queries and passes proximity and the same token through selection', async () => {
  const search = { sessionToken, proximity: coordinate };
  expect(
    await (
      await post('address-suggestions', { ...search, query: ' P ' })
    ).json(),
  ).toEqual([]);
  expect(suggestAddressesViaMapbox).not.toHaveBeenCalled();
  vi.mocked(suggestAddressesViaMapbox).mockResolvedValue([suggestion]);
  vi.mocked(retrieveAddressViaMapbox).mockResolvedValue(address);
  const request = { ...search, query: 'Park' };
  const suggestions = await post('address-suggestions', request);
  expect(suggestions.status).toBe(200);
  expect(await suggestions.json()).toEqual([suggestion]);
  expect(suggestAddressesViaMapbox).toHaveBeenCalledWith({
    ...request,
    signal: expect.any(AbortSignal),
  });
  const selection = { sessionToken, providerId: suggestion.providerId };
  const result = await post('address-lookups', selection);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual(address);
  expect(retrieveAddressViaMapbox).toHaveBeenCalledWith({
    ...selection,
    signal: expect.any(AbortSignal),
  });
});

it('reverse geocodes coordinates and serializes a missing result as JSON null', async () => {
  vi.mocked(reverseGeocodeViaMapbox).mockResolvedValue(null);
  const response = await post('address-lookups', { coordinate });
  expect(response.status).toBe(200);
  expect(await response.json()).toBeNull();
  expect(reverseGeocodeViaMapbox).toHaveBeenCalledWith({
    coordinate,
    signal: expect.any(AbortSignal),
    failOnHttpError: true,
  });
});

it.each([
  ['address-lookups', { providerId: 'id' }],
  ['address-lookups', { providerId: 'id', sessionToken, coordinate }],
  ['address-lookups', { coordinate: { lat: 100, lng: 30 } }],
  ['address-suggestions', { query: 'Park', sessionToken, extra: true }],
] as const)('rejects invalid %s bodies', async (path, body) => {
  const response = await post(path, body);
  expect(response.status).toBe(422);
  expect(response.headers.get('content-type')).toContain(
    'application/problem+json',
  );
  expect(suggestAddressesViaMapbox).not.toHaveBeenCalled();
  expect(retrieveAddressViaMapbox).not.toHaveBeenCalled();
  expect(reverseGeocodeViaMapbox).not.toHaveBeenCalled();
});

it.each([
  ['Error', 502],
  ['AbortError', 504],
  ['TimeoutError', 504],
] as const)('redacts provider %s', async (name, status) => {
  vi.mocked(reverseGeocodeViaMapbox).mockRejectedValue(
    new DOMException('sensitive', name),
  );
  const response = await post('address-lookups', { coordinate });
  expect(response.status).toBe(status);
  expect(await response.text()).not.toContain('sensitive');
});

it('aborts in-flight provider work when the client disconnects', async () => {
  const client = new AbortController();
  let providerSignal: AbortSignal | undefined;
  vi.mocked(suggestAddressesViaMapbox).mockImplementation(
    ({ signal }) =>
      new Promise((resolve) => {
        if (!signal) throw new Error('Missing provider signal');
        providerSignal = signal;
        signal.addEventListener('abort', () => resolve([]), { once: true });
      }),
  );
  const response = post(
    'address-suggestions',
    { query: 'Park', sessionToken },
    client.signal,
  );
  await vi.waitFor(() => expect(providerSignal).toBeDefined());
  client.abort();
  await expect(response).rejects.toMatchObject({ name: 'AbortError' });
  await vi.waitFor(() => expect(providerSignal?.aborted).toBe(true));
});
