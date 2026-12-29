import { describe, expect, it } from 'vitest';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import { liveBatteryPercentFromFleet } from '#/server/modules/planning-context/helpers/live-battery-percent';
import type { TeslaVehicleSummary } from '#/shared/tesla/client';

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

describe('liveBatteryPercentFromFleet', () => {
  it('prefers usable charge on the selected Fleet vehicle', () => {
    expect(
      liveBatteryPercentFromFleet(
        [
          fakeCar({ id: 'other', usableBatteryLevel: 12 }),
          fakeCar({ id: 'vid', usableBatteryLevel: 43, batteryLevel: 50 }),
        ],
        fakeVehicle(),
      ),
    ).toBe(43);
  });

  it('falls back to batteryLevel when usable charge is missing', () => {
    expect(
      liveBatteryPercentFromFleet(
        [fakeCar({ batteryLevel: 61 })],
        fakeVehicle(),
      ),
    ).toBe(61);
  });

  it('returns null when the fleet has no car matching the saved vehicle', () => {
    expect(
      liveBatteryPercentFromFleet(
        [fakeCar({ id: 'other', vin: 'OTHERVIN', usableBatteryLevel: 80 })],
        fakeVehicle(),
      ),
    ).toBeNull();
  });

  it('returns null when the vehicle is asleep or unreported', () => {
    expect(
      liveBatteryPercentFromFleet(
        [
          fakeCar({
            batteryLevel: null,
            usableBatteryLevel: null,
            state: 'asleep',
          }),
        ],
        fakeVehicle(),
      ),
    ).toBeNull();
  });
});
