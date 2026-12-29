import { describe, expect, it, vi } from 'vitest';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import type { TeslaVehicleSummary } from '#/server/integrations/tesla/fleet/fleet-api';
import {
  liveBatteryPercentForDriver,
  type PlanningFleetDriver,
  type PlanningFleetReader,
} from '#/server/modules/plan/liveBatteryForContext';
import type { Driver } from '#/server/platform/http/driver';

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
