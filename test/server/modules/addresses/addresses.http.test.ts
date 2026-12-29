import 'reflect-metadata';
import { beforeEach, expect, it, vi } from 'vitest';
import { AddressesModule } from '#/server/modules/addresses/addresses.module';
import { LookUpAddressQuery } from '#/server/modules/addresses/queries/look-up-address.query';
import { SuggestAddressesQuery } from '#/server/modules/addresses/queries/suggest-addresses.query';
import {
  createNestHttpTestDriver,
  listenGuardedNestApp,
  registerNestHttpServer,
} from '#test/support/nestTestApp';

const mocks = vi.hoisted(() => ({
  suggest: vi.fn(),
  lookup: vi.fn(),
}));

const driver = createNestHttpTestDriver();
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

let url = '';
registerNestHttpServer(
  () =>
    listenGuardedNestApp({
      module: AddressesModule,
      driver,
      configureBuilder: (builder) =>
        builder
          .overrideProvider(SuggestAddressesQuery)
          .useValue({ execute: mocks.suggest })
          .overrideProvider(LookUpAddressQuery)
          .useValue({ execute: mocks.lookup }),
    }),
  '/api',
  (server) => {
    url = server.url;
  },
);
beforeEach(() => vi.resetAllMocks());

function post(path: string, body: unknown, signal?: AbortSignal) {
  return fetch(`${url}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
}

it('skips short queries and passes proximity and the same token through selection', async () => {
  const search = { sessionToken, proximity: coordinate };
  expect(
    await (
      await post('address-suggestions', { ...search, query: ' P ' })
    ).json(),
  ).toEqual([]);
  expect(mocks.suggest).not.toHaveBeenCalled();
  mocks.suggest.mockResolvedValue([suggestion]);
  mocks.lookup.mockResolvedValue(address);
  const request = { ...search, query: 'Park' };
  const suggestions = await post('address-suggestions', request);
  expect(suggestions.status).toBe(200);
  expect(await suggestions.json()).toEqual([suggestion]);
  expect(mocks.suggest).toHaveBeenCalledWith({
    ...request,
    signal: expect.any(AbortSignal),
  });
  const selection = { sessionToken, providerId: suggestion.providerId };
  const result = await post('address-lookups', selection);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual(address);
  expect(mocks.lookup).toHaveBeenCalledWith({
    ...selection,
    signal: expect.any(AbortSignal),
  });
});

it('reverse geocodes coordinates and serializes a missing result as JSON null', async () => {
  mocks.lookup.mockResolvedValue(null);
  const response = await post('address-lookups', { coordinate });
  expect(response.status).toBe(200);
  expect(await response.json()).toBeNull();
  expect(mocks.lookup).toHaveBeenCalledWith({
    coordinate,
    signal: expect.any(AbortSignal),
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
  expect(mocks.suggest).not.toHaveBeenCalled();
  expect(mocks.lookup).not.toHaveBeenCalled();
});

it.each([
  ['Error', 502],
  ['AbortError', 504],
  ['TimeoutError', 504],
] as const)('redacts provider %s', async (name, status) => {
  mocks.lookup.mockRejectedValue(new DOMException('sensitive', name));
  const response = await post('address-lookups', { coordinate });
  expect(response.status).toBe(status);
  expect(await response.text()).not.toContain('sensitive');
});

it('aborts in-flight provider work when the client disconnects', async () => {
  const client = new AbortController();
  let providerSignal: AbortSignal | undefined;
  mocks.suggest.mockImplementation(
    ({ signal }: { signal?: AbortSignal }) =>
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
