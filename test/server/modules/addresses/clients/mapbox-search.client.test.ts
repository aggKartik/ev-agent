import { afterEach, expect, it, vi } from 'vitest';
import { mapboxReverseGeocode } from '#/server/modules/addresses/clients/mapbox-search.client';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('returns null for a successful reverse geocode with no match', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        features: [],
      }),
    ),
  );

  await expect(
    mapboxReverseGeocode({ coordinate: { lat: 40, lng: -74 } }),
  ).resolves.toBeNull();
});

it('returns null for a provider HTTP error on the legacy reverse path', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('rate limited', { status: 429 })),
  );

  await expect(
    mapboxReverseGeocode({ coordinate: { lat: 40, lng: -74 } }),
  ).resolves.toBeNull();
});

it('throws for a provider HTTP error when REST asks to fail closed', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('rate limited', { status: 429 })),
  );

  await expect(
    mapboxReverseGeocode({
      coordinate: { lat: 40, lng: -74 },
      failOnHttpError: true,
    }),
  ).rejects.toThrow('Mapbox reverse geocode failed (429)');
});
