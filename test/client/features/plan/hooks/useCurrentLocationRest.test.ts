/** @vitest-environment jsdom */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCurrentLocationRest } from '#/client/features/plan/hooks/useCurrentLocationRest';
import {
  expectDeniedLookup,
  expectDeviceLocation,
  expectEmptyLocation,
  expectTeslaLocation,
  renderHook,
  stubDeniedGeolocation,
  stubDeviceGeolocation,
  stubMissingGeolocation,
} from '#test/support/currentLocationHarness';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { jsonResponse, queryWrapper } from '#test/support/queryHarness';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubLocationFetch(args: { location: unknown; address?: unknown }) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/me/tesla/vehicle-location') {
        return jsonResponse(args.location);
      }
      if (path === '/api/address-lookups') {
        return jsonResponse(args.address ?? null);
      }
      return new Response('unexpected', { status: 500 });
    }),
  );
}

function renderRestLocation() {
  return renderHook(() => useCurrentLocationRest('user_a'), {
    wrapper: queryWrapper(),
  });
}

describe('useCurrentLocationRest', () => {
  it('prefers Tesla GPS and reverse-geocodes the coordinate', async () => {
    stubLocationFetch({
      location: p1Fixtures.location,
      address: p1Fixtures.resolvedAddress,
    });
    const { result } = renderRestLocation();
    await expectTeslaLocation(
      result,
      p1Fixtures.resolvedAddress,
      p1Fixtures.location.asOf,
    );
  });

  it('falls back to the Tesla GPS label when reverse lookup is empty', async () => {
    stubLocationFetch({ location: p1Fixtures.location, address: null });
    const { result } = renderRestLocation();
    await waitFor(() => {
      expect(result.current.address?.full).toBe('Tesla GPS fix');
    });
  });

  it('uses device GPS when Tesla has no location', async () => {
    stubLocationFetch({ location: null, address: null });
    stubDeviceGeolocation();
    const { result } = renderRestLocation();
    await expectDeviceLocation(result);
  });

  it('finishes lookup when device GPS is denied', async () => {
    stubLocationFetch({ location: null });
    stubDeniedGeolocation();
    const { result } = renderRestLocation();
    await expectDeniedLookup(result);
  });

  it('finishes lookup when geolocation is unavailable', async () => {
    stubLocationFetch({ location: null });
    stubMissingGeolocation();
    await expectEmptyLocation(renderRestLocation().result);
  });
});
