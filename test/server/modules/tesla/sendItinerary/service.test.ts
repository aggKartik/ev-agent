import type { Kysely } from 'kysely';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '#/server/common/database/types';
import type { TeslaAccessError } from '#/server/modules/tesla/accessError';
import { sendItineraryToTesla } from '#/server/modules/tesla/sendItinerary/service';
import { OAuthError } from '#/server/oauth/errors';
import { makePlanResult } from '#test/support/testFactories';

const mocks = vi.hoisted(() => ({
  getVehicle: vi.fn(),
  loadFleet: vi.fn(),
  getLinkedStatus: vi.fn(),
  getFreshAccessToken: vi.fn(),
  sendWaypoints: vi.fn(),
  getCapability: vi.fn(),
}));

vi.mock('#/server/capabilities/vehicles/store', () => ({
  getVehicle: mocks.getVehicle,
}));

vi.mock('#/server/modules/tesla/fleetReader', () => ({
  readTeslaFleetForDriver: mocks.loadFleet,
}));

vi.mock('#/server/oauth/store', () => ({
  getLinkedStatus: mocks.getLinkedStatus,
  getFreshAccessToken: mocks.getFreshAccessToken,
}));

vi.mock('#/server/integrations/tesla/commands/navigation', () => ({
  sendTeslaNavigationWaypoints: mocks.sendWaypoints,
}));

vi.mock('#/server/modules/tesla/sendItinerary/capability', () => ({
  getSendItineraryCapability: mocks.getCapability,
}));

function ctx() {
  return {
    clerkUserId: 'clerk_123',
    db: {} as Kysely<Database>,
    getUserId: async () => 42,
    headers: new Headers(),
    userId: 42,
  };
}

describe('sendItineraryToTesla', () => {
  beforeEach(() => {
    mocks.getVehicle.mockReset();
    mocks.loadFleet.mockReset();
    mocks.getLinkedStatus.mockReset();
    mocks.getFreshAccessToken.mockReset();
    mocks.sendWaypoints.mockReset();
    mocks.getCapability.mockReset();

    mocks.getCapability.mockReturnValue({
      available: true,
      reason: null,
    });
    mocks.getLinkedStatus.mockResolvedValue({
      linked: true,
      scope: 'openid offline_access vehicle_device_data vehicle_cmds',
      expiresAt: new Date(),
    });
    mocks.getVehicle.mockResolvedValue({
      teslaVehicleId: 'vehicle-1',
      vin: '5YJ3E1EA7PF000001',
    });
    mocks.loadFleet.mockResolvedValue([
      {
        id: 'vehicle-1',
        vin: '5YJ3E1EA7PF000001',
        displayName: 'Roadtrip Car',
      },
    ]);
    mocks.getFreshAccessToken.mockResolvedValue('fresh-token');
    mocks.sendWaypoints.mockResolvedValue({
      command: 'navigation_waypoints_request',
    });
  });

  it('rejects before dispatch when Send to Tesla is disabled', async () => {
    mocks.getCapability.mockReturnValue({
      available: false,
      reason:
        'Send to Tesla is disabled until this deployment verifies command proxy support for navigation waypoints.',
    });

    await expect(
      sendItineraryToTesla(ctx(), { result: makePlanResult() }),
    ).rejects.toMatchObject({
      code: 'precondition_failed',
      message:
        'Send to Tesla is disabled until this deployment verifies command proxy support for navigation waypoints.',
    } satisfies Partial<TeslaAccessError>);

    expect(mocks.getLinkedStatus).not.toHaveBeenCalled();
    expect(mocks.sendWaypoints).not.toHaveBeenCalled();
  });

  it('rejects unlinked Tesla accounts', async () => {
    mocks.getLinkedStatus.mockResolvedValue({
      linked: false,
      scope: null,
      expiresAt: null,
    });

    await expect(
      sendItineraryToTesla(ctx(), { result: makePlanResult() }),
    ).rejects.toMatchObject({
      code: 'precondition_failed',
      message: 'Tesla account not linked.',
    } satisfies Partial<TeslaAccessError>);
  });

  it('requires the vehicle_cmds OAuth scope', async () => {
    mocks.getLinkedStatus.mockResolvedValue({
      linked: true,
      scope: 'openid offline_access vehicle_device_data',
      expiresAt: new Date(),
    });

    await expect(
      sendItineraryToTesla(ctx(), { result: makePlanResult() }),
    ).rejects.toMatchObject({
      code: 'precondition_failed',
      message:
        'Tesla account must be reconnected with vehicle command access before sending navigation.',
    } satisfies Partial<TeslaAccessError>);
  });

  it('requires a VIN for the selected vehicle', async () => {
    mocks.loadFleet.mockResolvedValue([
      { id: 'vehicle-1', vin: null, displayName: 'Roadtrip Car' },
    ]);

    await expect(
      sendItineraryToTesla(ctx(), { result: makePlanResult() }),
    ).rejects.toMatchObject({
      code: 'precondition_failed',
      message: 'Selected Tesla vehicle is missing a VIN.',
    } satisfies Partial<TeslaAccessError>);
  });

  it('sends ordered waypoints to the selected Tesla', async () => {
    await expect(
      sendItineraryToTesla(ctx(), { result: makePlanResult() }),
    ).resolves.toEqual({
      sent: true,
      vehicleDisplayName: 'Roadtrip Car',
      vinSuffix: '000001',
      stopCount: 2,
      command: 'navigation_waypoints_request',
    });

    expect(mocks.getFreshAccessToken).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ slug: 'tesla' }),
      42,
      'vehicle_cmds',
    );
    expect(mocks.sendWaypoints).toHaveBeenCalledWith({
      accessToken: 'fresh-token',
      vin: '5YJ3E1EA7PF000001',
      waypoints: [
        { lat: 37.1, lon: -122.1, order: 1, name: 'Start' },
        { lat: 38.1, lon: -121.1, order: 2, name: 'End' },
      ],
    });
  });

  it('stops before dispatch if the refreshed token loses command permission', async () => {
    mocks.getFreshAccessToken.mockRejectedValue(
      new OAuthError('insufficient_scope', 'Reconnect your account.'),
    );
    await expect(
      sendItineraryToTesla(ctx(), { result: makePlanResult() }),
    ).rejects.toMatchObject({ code: 'precondition_failed' });
    expect(mocks.sendWaypoints).not.toHaveBeenCalled();
  });

  it('maps command sender failures to bad_gateway', async () => {
    mocks.sendWaypoints.mockRejectedValue(
      new OAuthError('vehicle_offline', 'Vehicle is offline.'),
    );

    await expect(
      sendItineraryToTesla(ctx(), { result: makePlanResult() }),
    ).rejects.toMatchObject({
      code: 'bad_gateway',
      message: 'Vehicle is offline.',
    } satisfies Partial<TeslaAccessError>);
  });
});
