import { renderHook, waitFor } from '@testing-library/react';
import { expect, vi } from 'vitest';
import type { CurrentLocation } from '#/client/features/plan/helpers/currentLocation';

export function stubDeviceGeolocation() {
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (success: PositionCallback) => {
        success({
          coords: { latitude: 30.27, longitude: -97.74 },
          timestamp: Date.parse('2026-12-28T18:00:00.000Z'),
        } as GeolocationPosition);
      },
    },
  });
}

export function stubDeniedGeolocation() {
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (
        _success: PositionCallback,
        error?: PositionErrorCallback,
      ) => {
        error?.({} as GeolocationPositionError);
      },
    },
  });
}

export function stubMissingGeolocation() {
  vi.stubGlobal('navigator', {});
}

export async function expectTeslaLocation(
  result: { current: CurrentLocation },
  address: unknown,
  asOf: string | null,
) {
  await waitFor(() => {
    expect(result.current.source).toBe('tesla');
  });
  expect(result.current.address).toEqual(address);
  expect(result.current.asOf).toBe(asOf);
  expect(result.current.isPending).toBe(false);
}

export async function expectDeviceLocation(result: {
  current: CurrentLocation;
}) {
  await waitFor(() => {
    expect(result.current.source).toBe('device');
  });
  expect(result.current.address?.full).toBe('Current location');
  expect(result.current.address?.coordinate).toEqual({
    lat: 30.27,
    lng: -97.74,
  });
}

export async function expectEmptyLocation(result: {
  current: CurrentLocation;
}) {
  await waitFor(() => {
    expect(result.current.isPending).toBe(false);
  });
  expect(result.current.address).toBeNull();
  expect(result.current.source).toBeNull();
}

export async function expectDeniedLookup(result: { current: CurrentLocation }) {
  await waitFor(() => {
    expect(result.current.isPending).toBe(false);
  });
  expect(result.current.source).toBeNull();
}

export { renderHook };
