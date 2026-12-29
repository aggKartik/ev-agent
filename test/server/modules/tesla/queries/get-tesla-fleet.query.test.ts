import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuthError } from '#/server/modules/oauth/errors';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import {
  getCached,
  invalidate,
  setCached,
  TeslaFleetCache,
} from '#/server/modules/tesla/tesla-fleet.cache';

const mocks = vi.hoisted(() => ({
  connectionStatus: vi.fn(),
  getFreshAccessToken: vi.fn(),
  fetchVehiclesWithState: vi.fn(),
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

function query() {
  const db = {} as never;
  return new GetTeslaFleetQuery(
    new GetConnectionStatusQuery(db),
    new OAuthTokenService(db),
    new TeslaFleetCache(),
  );
}

describe('GetTeslaFleetQuery', () => {
  beforeEach(() => {
    invalidate(42);
    mocks.connectionStatus.mockReset();
    mocks.getFreshAccessToken.mockReset();
    mocks.fetchVehiclesWithState.mockReset();
    mocks.connectionStatus.mockResolvedValue({
      linked: true,
      scope: 'openid',
      expiresAt: new Date(),
    });
  });

  it('returns cached telemetry only while Tesla remains linked', async () => {
    setCached(42, [car]);

    await expect(query().execute({ userId: 42 })).resolves.toMatchObject({
      vehicles: [expect.objectContaining({ id: '99' })],
    });
    expect(mocks.getFreshAccessToken).not.toHaveBeenCalled();
    expect(mocks.fetchVehiclesWithState).not.toHaveBeenCalled();
    expect(mocks.connectionStatus).toHaveBeenCalledWith({
      provider: expect.objectContaining({ slug: 'tesla' }),
      userId: 42,
    });
  });

  it('drops cached telemetry after Tesla is disconnected', async () => {
    setCached(42, [car]);
    mocks.connectionStatus.mockResolvedValue({
      linked: false,
      scope: null,
      expiresAt: null,
    });

    await expect(query().execute({ userId: 42 })).rejects.toMatchObject({
      name: 'TeslaAccessError',
      code: 'precondition_failed',
    });
    expect(getCached(42)).toBeNull();
    expect(mocks.fetchVehiclesWithState).not.toHaveBeenCalled();
  });

  it('decorates cached vehicles with onboarding identity', async () => {
    setCached(42, [car]);

    await expect(query().execute({ userId: 42 })).resolves.toMatchObject({
      vehicles: [
        expect.objectContaining({
          id: '99',
          onboardingIdentity: expect.objectContaining({
            id: '99',
            make: 'Tesla',
          }),
        }),
      ],
    });
  });

  it('uses the cache fetch time and reloads when fresh is requested', async () => {
    setCached(42, [car]);

    await expect(query().execute({ userId: 42 })).resolves.toMatchObject({
      vehicles: [expect.objectContaining({ id: '99' })],
      refreshedAt: expect.any(String),
    });

    mocks.fetchVehiclesWithState.mockResolvedValue([car]);
    mocks.getFreshAccessToken.mockResolvedValue('token');
    await query().execute({ userId: 42, fresh: true });
    expect(mocks.fetchVehiclesWithState).toHaveBeenCalled();
  });

  it('maps partner registration failures', async () => {
    mocks.getFreshAccessToken.mockRejectedValue(
      new OAuthError('http_412', 'nope'),
    );
    await expect(query().execute({ userId: 42 })).rejects.toMatchObject({
      code: 'precondition_required',
    });
  });
});
