import { beforeEach, expect, it, vi } from 'vitest';
import {
  getCached,
  invalidate,
  setCached,
} from '#/server/integrations/tesla/fleet/cache';
import { loadTeslaFleetVehiclesForInternalUser } from '#/server/integrations/tesla/fleet/loadUserFleet';
import { NotLinkedError } from '#/server/oauth/errors';

const mocks = vi.hoisted(() => ({
  getLinkedStatus: vi.fn(),
  getFreshAccessToken: vi.fn(),
  fetchVehiclesWithState: vi.fn(),
}));

vi.mock('#/server/oauth/store', () => ({
  getLinkedStatus: mocks.getLinkedStatus,
  getFreshAccessToken: mocks.getFreshAccessToken,
}));

vi.mock('#/server/integrations/tesla/auth/provider', () => ({
  teslaProvider: { slug: 'tesla' },
}));

vi.mock('#/server/integrations/tesla/config', () => ({
  teslaRegion: () => 'na',
}));

vi.mock('#/server/integrations/tesla/fleet/fleet-api', () => ({
  fetchVehiclesWithState: mocks.fetchVehiclesWithState,
}));

const car = {
  id: '99',
  vin: '5YJYGDEE0LF000000',
  displayName: 'Roadtrip',
  state: 'online',
  odometerMi: null,
  batteryLevel: 80,
  usableBatteryLevel: 80,
  chargeLimitSoc: null,
  batteryRangeMi: null,
  latitude: 37.1,
  longitude: -122.1,
  gpsAsOf: null,
};

beforeEach(() => {
  invalidate(42);
  mocks.getLinkedStatus.mockReset();
  mocks.getFreshAccessToken.mockReset();
  mocks.fetchVehiclesWithState.mockReset();
});

it('returns cached telemetry only while Tesla remains linked', async () => {
  mocks.getLinkedStatus.mockResolvedValue({
    linked: true,
    scope: 'openid',
    expiresAt: new Date(),
  });
  setCached(42, [car]);

  await expect(
    loadTeslaFleetVehiclesForInternalUser({ db: {} as never, userId: 42 }),
  ).resolves.toEqual([car]);
  expect(mocks.getFreshAccessToken).not.toHaveBeenCalled();
  expect(mocks.fetchVehiclesWithState).not.toHaveBeenCalled();
});

it('drops cached telemetry after Tesla is disconnected', async () => {
  setCached(42, [car]);
  mocks.getLinkedStatus.mockResolvedValue({
    linked: false,
    scope: null,
    expiresAt: null,
  });

  await expect(
    loadTeslaFleetVehiclesForInternalUser({ db: {} as never, userId: 42 }),
  ).rejects.toBeInstanceOf(NotLinkedError);
  expect(getCached(42)).toBeNull();
  expect(mocks.fetchVehiclesWithState).not.toHaveBeenCalled();
});
