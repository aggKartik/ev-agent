/** @vitest-environment jsdom */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { p1Fixtures } from '#/lib/p1Fixtures';
import {
  expectDeniedLookup,
  expectDeviceLocation,
  expectEmptyLocation,
  expectTeslaLocation,
  renderHook,
  stubDeniedGeolocation,
  stubDeviceGeolocation,
  stubMissingGeolocation,
} from './currentLocationHarness';
import { useCurrentLocation } from './useCurrentLocation';

const teslaQuery = vi.hoisted(() => vi.fn());
const reverseQuery = vi.hoisted(() => vi.fn());

vi.mock('#/lib/trpc', () => ({
  trpc: {
    tesla: { currentLocation: { useQuery: teslaQuery } },
    plan: { reverseGeocode: { useQuery: reverseQuery } },
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderStartLocation() {
  return renderHook(() => useCurrentLocation());
}

describe('useCurrentLocation', () => {
  it('prefers Tesla GPS and reverse-geocodes the coordinate', async () => {
    teslaQuery.mockReturnValue({ data: p1Fixtures.location, isLoading: false });
    reverseQuery.mockReturnValue({ data: p1Fixtures.resolvedAddress });
    const { result } = renderStartLocation();
    await expectTeslaLocation(
      result,
      p1Fixtures.resolvedAddress,
      p1Fixtures.location.asOf,
    );
  });

  it('falls back to the Tesla GPS label when reverse lookup is empty', async () => {
    teslaQuery.mockReturnValue({ data: p1Fixtures.location, isLoading: false });
    reverseQuery.mockReturnValue({ data: null });
    const { result } = renderStartLocation();
    await waitFor(() => {
      expect(result.current.address?.full).toBe('Tesla GPS fix');
    });
  });

  it('uses device GPS when Tesla has no location', async () => {
    teslaQuery.mockReturnValue({ data: null, isLoading: false });
    reverseQuery.mockReturnValue({ data: null });
    stubDeviceGeolocation();
    const { result } = renderStartLocation();
    await expectDeviceLocation(result);
  });

  it('finishes lookup when device GPS is denied', async () => {
    teslaQuery.mockReturnValue({ data: null, isLoading: false });
    reverseQuery.mockReturnValue({ data: undefined });
    stubDeniedGeolocation();
    const { result } = renderStartLocation();
    await expectDeniedLookup(result);
  });

  it('finishes lookup when geolocation is unavailable', async () => {
    teslaQuery.mockReturnValue({ data: null, isLoading: false });
    reverseQuery.mockReturnValue({ data: undefined });
    stubMissingGeolocation();
    await expectEmptyLocation(renderStartLocation().result);
  });
});
