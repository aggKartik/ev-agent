import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readTeslaFleetForDriver,
  readTeslaFleetSnapshot,
} from '#/server/modules/tesla/fleetReader';
import { NotLinkedError, OAuthError } from '#/server/oauth/errors';

const mocks = vi.hoisted(() => ({
  connectionStatus: vi.fn(),
  getFreshAccessToken: vi.fn(),
  fetchVehiclesWithState: vi.fn(),
  getCached: vi.fn(),
  getCachedEntry: vi.fn(),
  invalidate: vi.fn(),
  setCached: vi.fn(),
}));

vi.mock('#/server/modules/oauth/queries/get-connection-status.query', () => ({
  GetConnectionStatusQuery: class {
    execute = mocks.connectionStatus;
  },
}));

vi.mock('#/server/modules/oauth/oauth-token.service', () => ({
  OAuthTokenService: class {
    getFreshAccessToken = mocks.getFreshAccessToken;
  },
}));

vi.mock('#/server/modules/tesla/clients/tesla-fleet.client', () => ({
  fetchVehiclesWithState: mocks.fetchVehiclesWithState,
}));

vi.mock('#/server/modules/tesla/tesla.config', () => ({
  teslaRegion: () => 'na',
}));

vi.mock('#/server/modules/tesla/tesla-fleet.cache', () => ({
  TeslaFleetCache: class {
    getCached = mocks.getCached;
    getCachedEntry = mocks.getCachedEntry;
    invalidate = mocks.invalidate;
    setCached = mocks.setCached;
  },
  getCached: mocks.getCached,
  getCachedEntry: mocks.getCachedEntry,
  invalidate: mocks.invalidate,
  setCached: mocks.setCached,
}));

const driver = { db: {} as never, userId: 42 };

const car = {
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

describe('tesla fleet reader', () => {
  beforeEach(() => {
    mocks.connectionStatus.mockReset();
    mocks.getFreshAccessToken.mockReset();
    mocks.fetchVehiclesWithState.mockReset();
    mocks.getCached.mockReset();
    mocks.getCachedEntry.mockReset();
    mocks.invalidate.mockReset();
    mocks.setCached.mockReset();
    mocks.connectionStatus.mockResolvedValue({
      linked: true,
      scope: 'openid',
      expiresAt: new Date(),
    });
    mocks.getCached.mockReturnValue([car]);
    mocks.getCachedEntry.mockReturnValue({
      fetchedAt: Date.parse('2026-05-17T12:00:00.000Z'),
      value: [car],
    });
  });

  it('returns vehicles without wrapping them in tRPC errors', async () => {
    await expect(readTeslaFleetForDriver(driver)).resolves.toEqual([car]);
    expect(mocks.connectionStatus).toHaveBeenCalledWith({
      provider: expect.objectContaining({ slug: 'tesla' }),
      userId: 42,
    });
  });

  it('maps an unlinked account to a protocol-agnostic precondition', async () => {
    mocks.connectionStatus.mockResolvedValue({
      linked: false,
      scope: null,
      expiresAt: null,
    });
    await expect(readTeslaFleetForDriver(driver)).rejects.toMatchObject({
      name: 'TeslaAccessError',
      code: 'precondition_failed',
    });
    expect(NotLinkedError).toBeDefined();
  });

  it('uses the cache fetch time and reloads when fresh is requested', async () => {
    await expect(readTeslaFleetSnapshot(driver)).resolves.toMatchObject({
      refreshedAt: '2026-05-17T12:00:00.000Z',
      vehicles: [expect.objectContaining({ id: '99' })],
    });
    expect(mocks.invalidate).not.toHaveBeenCalled();

    await readTeslaFleetSnapshot(driver, { fresh: true });
    expect(mocks.invalidate).toHaveBeenCalledWith(42);
  });

  it('maps partner registration failures', async () => {
    mocks.getCached.mockReturnValue(null);
    mocks.getFreshAccessToken.mockRejectedValue(
      new OAuthError('http_412', 'nope'),
    );
    await expect(readTeslaFleetForDriver(driver)).rejects.toMatchObject({
      code: 'precondition_required',
    });
  });
});
