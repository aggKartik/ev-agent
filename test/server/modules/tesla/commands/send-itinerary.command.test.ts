import type { Kysely } from 'kysely';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '#/server/common/database/types';
import { OAuthError } from '#/server/modules/oauth/errors';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import { GetConnectionStatusQuery } from '#/server/modules/oauth/queries/get-connection-status.query';
import { SendItineraryCommand } from '#/server/modules/tesla/commands/send-itinerary.command';
import { GetNavigationCapabilityQuery } from '#/server/modules/tesla/queries/get-navigation-capability.query';
import { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import type { TeslaAccessError } from '#/server/modules/tesla/tesla-access.error';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import { makePlanResult } from '#test/support/testFactories';

const mocks = vi.hoisted(() => ({
  getVehicle: vi.fn(),
  fleetExecute: vi.fn(),
  connectionStatus: vi.fn(),
  getFreshAccessToken: vi.fn(),
  sendWaypoints: vi.fn(),
  getCapability: vi.fn(),
}));

vi.mock('#/server/modules/vehicles/queries/get-vehicle.query', () => ({
  GetVehicleQuery: class {
    execute = mocks.getVehicle;
  },
}));

vi.mock('#/server/modules/tesla/queries/get-tesla-fleet.query', () => ({
  GetTeslaFleetQuery: class {
    execute = mocks.fleetExecute;
  },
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

vi.mock('#/server/modules/tesla/clients/tesla-navigation.client', () => ({
  sendTeslaNavigationWaypoints: mocks.sendWaypoints,
}));

vi.mock(
  '#/server/modules/tesla/queries/get-navigation-capability.query',
  () => ({
    GetNavigationCapabilityQuery: class {
      execute = mocks.getCapability;
    },
  }),
);

function command() {
  const db = {} as Kysely<Database>;
  return new SendItineraryCommand(
    new GetNavigationCapabilityQuery(),
    new GetConnectionStatusQuery(db),
    new GetTeslaFleetQuery(
      new GetConnectionStatusQuery(db),
      new OAuthTokenService(db),
      {} as never,
    ),
    new GetVehicleQuery(db),
    new OAuthTokenService(db),
  );
}

function send(input: { result: ReturnType<typeof makePlanResult> }) {
  return command().execute({ userId: 42, input });
}

function fleetSnapshot(
  vehicles: Array<{
    id: string;
    vin: string | null;
    displayName: string | null;
  }>,
) {
  return {
    vehicles,
    refreshedAt: '2026-05-17T12:00:00.000Z',
  };
}

describe('SendItineraryCommand', () => {
  beforeEach(() => {
    mocks.getVehicle.mockReset();
    mocks.fleetExecute.mockReset();
    mocks.connectionStatus.mockReset();
    mocks.getFreshAccessToken.mockReset();
    mocks.sendWaypoints.mockReset();
    mocks.getCapability.mockReset();

    mocks.getCapability.mockResolvedValue({
      available: true,
      reason: null,
    });
    mocks.connectionStatus.mockResolvedValue({
      linked: true,
      scope: 'openid offline_access vehicle_device_data vehicle_cmds',
      expiresAt: new Date(),
    });
    mocks.getVehicle.mockResolvedValue({
      teslaVehicleId: 'vehicle-1',
      vin: '5YJ3E1EA7PF000001',
    });
    mocks.fleetExecute.mockResolvedValue(
      fleetSnapshot([
        {
          id: 'vehicle-1',
          vin: '5YJ3E1EA7PF000001',
          displayName: 'Roadtrip Car',
        },
      ]),
    );
    mocks.getFreshAccessToken.mockResolvedValue('fresh-token');
    mocks.sendWaypoints.mockResolvedValue({
      command: 'navigation_waypoints_request',
    });
  });

  it('rejects before dispatch when Send to Tesla is disabled', async () => {
    mocks.getCapability.mockResolvedValue({
      available: false,
      reason:
        'Send to Tesla is disabled until this deployment verifies command proxy support for navigation waypoints.',
    });

    await expect(send({ result: makePlanResult() })).rejects.toMatchObject({
      code: 'precondition_failed',
      message:
        'Send to Tesla is disabled until this deployment verifies command proxy support for navigation waypoints.',
    } satisfies Partial<TeslaAccessError>);

    expect(mocks.connectionStatus).not.toHaveBeenCalled();
    expect(mocks.sendWaypoints).not.toHaveBeenCalled();
  });

  it('rejects unlinked Tesla accounts', async () => {
    mocks.connectionStatus.mockResolvedValue({
      linked: false,
      scope: null,
      expiresAt: null,
    });

    await expect(send({ result: makePlanResult() })).rejects.toMatchObject({
      code: 'precondition_failed',
      message: 'Tesla account not linked.',
    } satisfies Partial<TeslaAccessError>);
  });

  it('requires the vehicle_cmds OAuth scope', async () => {
    mocks.connectionStatus.mockResolvedValue({
      linked: true,
      scope: 'openid offline_access vehicle_device_data',
      expiresAt: new Date(),
    });

    await expect(send({ result: makePlanResult() })).rejects.toMatchObject({
      code: 'precondition_failed',
      message:
        'Tesla account must be reconnected with vehicle command access before sending navigation.',
    } satisfies Partial<TeslaAccessError>);
  });

  it('requires a VIN for the selected vehicle', async () => {
    mocks.fleetExecute.mockResolvedValue(
      fleetSnapshot([
        { id: 'vehicle-1', vin: null, displayName: 'Roadtrip Car' },
      ]),
    );

    await expect(send({ result: makePlanResult() })).rejects.toMatchObject({
      code: 'precondition_failed',
      message: 'Selected Tesla vehicle is missing a VIN.',
    } satisfies Partial<TeslaAccessError>);
  });

  it('sends ordered waypoints to the selected Tesla', async () => {
    await expect(send({ result: makePlanResult() })).resolves.toEqual({
      sent: true,
      vehicleDisplayName: 'Roadtrip Car',
      vinSuffix: '000001',
      stopCount: 2,
      command: 'navigation_waypoints_request',
    });

    expect(mocks.getFreshAccessToken).toHaveBeenCalledWith(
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
    await expect(send({ result: makePlanResult() })).rejects.toMatchObject({
      code: 'precondition_failed',
    });
    expect(mocks.sendWaypoints).not.toHaveBeenCalled();
  });

  it('maps command sender failures to bad_gateway', async () => {
    mocks.sendWaypoints.mockRejectedValue(
      new OAuthError('vehicle_offline', 'Vehicle is offline.'),
    );

    await expect(send({ result: makePlanResult() })).rejects.toMatchObject({
      code: 'bad_gateway',
      message: 'Vehicle is offline.',
    } satisfies Partial<TeslaAccessError>);
  });
});
