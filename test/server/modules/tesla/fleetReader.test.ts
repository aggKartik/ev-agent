import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readTeslaFleetForDriver,
  readTeslaFleetSnapshot,
} from '#/server/modules/tesla/fleetReader';
import { NotLinkedError, OAuthError } from '#/server/oauth/errors';

const mocks = vi.hoisted(() => ({
  loadFleet: vi.fn(),
  getCachedEntry: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock('#/server/integrations/tesla/fleet/loadUserFleet', () => ({
  loadTeslaFleetVehiclesForInternalUser: mocks.loadFleet,
}));

vi.mock('#/server/integrations/tesla/fleet/cache', () => ({
  getCachedEntry: mocks.getCachedEntry,
  invalidate: mocks.invalidate,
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
    mocks.loadFleet.mockReset();
    mocks.getCachedEntry.mockReset();
    mocks.invalidate.mockReset();
    mocks.loadFleet.mockResolvedValue([car]);
    mocks.getCachedEntry.mockReturnValue({
      fetchedAt: Date.parse('2026-05-17T12:00:00.000Z'),
      value: [car],
    });
  });

  it('returns vehicles without wrapping them in tRPC errors', async () => {
    await expect(readTeslaFleetForDriver(driver)).resolves.toEqual([car]);
    expect(mocks.loadFleet).toHaveBeenCalledWith({ db: driver.db, userId: 42 });
  });

  it('maps an unlinked account to a protocol-agnostic precondition', async () => {
    mocks.loadFleet.mockRejectedValue(new NotLinkedError('tesla'));
    await expect(readTeslaFleetForDriver(driver)).rejects.toMatchObject({
      name: 'TeslaAccessError',
      code: 'precondition_failed',
    });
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
    mocks.loadFleet.mockRejectedValue(new OAuthError('http_412', 'nope'));
    await expect(readTeslaFleetForDriver(driver)).rejects.toMatchObject({
      code: 'precondition_required',
    });
  });
});
