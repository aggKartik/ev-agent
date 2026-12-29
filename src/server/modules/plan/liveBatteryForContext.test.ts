import { TRPCError } from '@trpc/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import type { TeslaVehicleSummary } from '#/server/integrations/tesla/fleet/fleet-api';
import {
  liveBatteryPercentForDriver,
  liveBatteryPercentForPlanContext,
  type PlanningFleetDriver,
  type PlanningFleetReader,
} from '#/server/modules/plan/liveBatteryForContext';
import { loadTeslaFleetVehiclesProtected } from '#/server/modules/tesla/loadFleetTrpc';
import type { Context } from '#/server/platform/context';
import type { Driver } from '#/server/platform/http/driver';

vi.mock('#/server/modules/tesla/loadFleetTrpc', () => ({
  loadTeslaFleetVehiclesProtected: vi.fn(),
}));

type AuthedCtx = Context & { userId: number };

const loadFleetMock = vi.mocked(loadTeslaFleetVehiclesProtected);

function fakeCtx(): AuthedCtx {
  return { userId: 1 } as AuthedCtx;
}

function fakeVehicle(): VehicleRow {
  return {
    id: 1,
    userId: 1,
    make: 'Tesla',
    model: '3',
    year: '2024',
    vin: null,
    teslaVehicleId: 'vid',
    targetArrivalSocPercent: 20,
    postChargeSocPercent: 80,
    overrideUsableRangeMiles: null,
    overrideBatteryCapacityKwh: null,
    overrideConsumptionWhPerMile: null,
    overrideConnectorTypes: null,
  };
}

const fakeDriver: PlanningFleetDriver = {
  userId: 1,
  db: {} as Driver['db'],
};

function fakeCar(
  overrides: Partial<TeslaVehicleSummary> = {},
): TeslaVehicleSummary {
  return {
    id: 'vid',
    vin: null,
    displayName: null,
    state: null,
    odometerMi: null,
    batteryLevel: 55,
    usableBatteryLevel: null,
    chargeLimitSoc: null,
    batteryRangeMi: null,
    latitude: null,
    longitude: null,
    gpsAsOf: null,
    ...overrides,
  };
}

describe('liveBatteryPercentForPlanContext', () => {
  beforeEach(() => {
    loadFleetMock.mockReset();
  });

  it('returns null when vehicle row is missing', async () => {
    await expect(
      liveBatteryPercentForPlanContext({ ctx: fakeCtx(), vehicle: null }),
    ).resolves.toBeNull();
    expect(loadFleetMock).not.toHaveBeenCalled();
  });

  for (const code of [
    'PRECONDITION_FAILED',
    'PRECONDITION_REQUIRED',
    'BAD_GATEWAY',
  ] as const) {
    it(`returns null on TRPCError ${code}`, async () => {
      loadFleetMock.mockRejectedValue(new TRPCError({ code, message: 'x' }));
      await expect(
        liveBatteryPercentForPlanContext({
          ctx: fakeCtx(),
          vehicle: fakeVehicle(),
        }),
      ).resolves.toBeNull();
    });
  }

  it('rethrows other TRPCError codes', async () => {
    loadFleetMock.mockRejectedValue(
      new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'x' }),
    );
    await expect(
      liveBatteryPercentForPlanContext({
        ctx: fakeCtx(),
        vehicle: fakeVehicle(),
      }),
    ).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  });
});

describe('liveBatteryPercentForDriver', () => {
  it('returns null without reading Fleet when the Driver has no vehicle', async () => {
    const loadFleet = vi.fn<PlanningFleetReader>();
    await expect(
      liveBatteryPercentForDriver({
        driver: fakeDriver,
        vehicle: null,
        loadFleet,
      }),
    ).resolves.toBeNull();
    expect(loadFleet).not.toHaveBeenCalled();
  });

  it('prefers usable charge on the selected Fleet vehicle', async () => {
    const loadFleet = vi
      .fn<PlanningFleetReader>()
      .mockResolvedValue([
        fakeCar({ id: 'other', usableBatteryLevel: 12 }),
        fakeCar({ id: 'vid', usableBatteryLevel: 43, batteryLevel: 50 }),
      ]);
    await expect(
      liveBatteryPercentForDriver({
        driver: fakeDriver,
        vehicle: fakeVehicle(),
        loadFleet,
      }),
    ).resolves.toBe(43);
    expect(loadFleet).toHaveBeenCalledWith(fakeDriver);
  });

  it('falls back to batteryLevel when usable charge is missing', async () => {
    const loadFleet = vi
      .fn<PlanningFleetReader>()
      .mockResolvedValue([fakeCar({ batteryLevel: 61 })]);
    await expect(
      liveBatteryPercentForDriver({
        driver: fakeDriver,
        vehicle: fakeVehicle(),
        loadFleet,
      }),
    ).resolves.toBe(61);
  });

  it('returns null when the fleet has no car matching the saved vehicle', async () => {
    const loadFleet = vi
      .fn<PlanningFleetReader>()
      .mockResolvedValue([
        fakeCar({ id: 'other', vin: 'OTHERVIN', usableBatteryLevel: 80 }),
      ]);
    await expect(
      liveBatteryPercentForDriver({
        driver: fakeDriver,
        vehicle: fakeVehicle(),
        loadFleet,
      }),
    ).resolves.toBeNull();
  });

  it('returns null when the vehicle is asleep or unreported', async () => {
    const loadFleet = vi.fn<PlanningFleetReader>().mockResolvedValue([
      fakeCar({
        batteryLevel: null,
        usableBatteryLevel: null,
        state: 'asleep',
      }),
    ]);
    await expect(
      liveBatteryPercentForDriver({
        driver: fakeDriver,
        vehicle: fakeVehicle(),
        loadFleet,
      }),
    ).resolves.toBeNull();
  });

  it.each([
    new Error('unlinked'),
    new Error('fleet down'),
  ])('returns null when Fleet reading fails', async (error) => {
    const loadFleet = vi.fn<PlanningFleetReader>().mockRejectedValue(error);
    await expect(
      liveBatteryPercentForDriver({
        driver: fakeDriver,
        vehicle: fakeVehicle(),
        loadFleet,
      }),
    ).resolves.toBeNull();
  });
});
