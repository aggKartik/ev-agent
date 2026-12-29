import { describe, expect, it, vi } from 'vitest';
import { GetPlanningContextQuery } from '#/server/modules/planning-context/queries/get-planning-context.query';
import type { GetTeslaFleetQuery } from '#/server/modules/tesla/queries/get-tesla-fleet.query';
import type { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import type { VehicleRow } from '#/server/modules/vehicles/types/vehicle-row';
import { getPlanActivityCatalog } from '#/shared/plan/helpers';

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

describe('GetPlanningContextQuery', () => {
  it('returns null without reading Fleet when the Driver has no vehicle', async () => {
    const vehicles = { execute: vi.fn().mockResolvedValue(null) };
    const fleet = { execute: vi.fn() };
    const query = new GetPlanningContextQuery(
      vehicles as unknown as GetVehicleQuery,
      fleet as unknown as GetTeslaFleetQuery,
    );
    await expect(query.execute({ userId: 1 })).resolves.toEqual({
      activities: getPlanActivityCatalog(),
      vehicleProfile: null,
      liveBatteryPercent: null,
    });
    expect(fleet.execute).not.toHaveBeenCalled();
  });

  it.each([
    new Error('unlinked'),
    new Error('fleet down'),
  ])('returns null when Fleet reading fails', async (error) => {
    const vehicles = { execute: vi.fn().mockResolvedValue(fakeVehicle()) };
    const fleet = { execute: vi.fn().mockRejectedValue(error) };
    const query = new GetPlanningContextQuery(
      vehicles as unknown as GetVehicleQuery,
      fleet as unknown as GetTeslaFleetQuery,
    );
    await expect(query.execute({ userId: 1 })).resolves.toMatchObject({
      liveBatteryPercent: null,
    });
  });
});
