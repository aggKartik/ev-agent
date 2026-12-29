import { describe, expect, it } from 'vitest';
import { upsertOverrides } from '#/server/capabilities/vehicles/store';

function vehicleRow() {
  return {
    id: 1,
    userId: 42,
    make: 'Tesla',
    model: 'Model Y',
    year: '2020',
    vin: '5YJYGDEE0LF000000',
    teslaVehicleId: '99',
    targetArrivalSocPercent: 15,
    postChargeSocPercent: 85,
    overrideUsableRangeMiles: 210,
    overrideBatteryCapacityKwh: null,
    overrideConsumptionWhPerMile: null,
    overrideConnectorTypes: ['CCS1'],
  };
}

describe('upsertOverrides', () => {
  it('binds connector overrides as JSON for the jsonb column', async () => {
    const captured: Record<string, unknown>[] = [];
    const row = vehicleRow();
    const db = {
      updateTable: () => ({
        set: (update: Record<string, unknown>) => {
          captured.push(update);
          return {
            where: () => ({
              execute: async () => undefined,
            }),
          };
        },
      }),
      selectFrom: () => ({
        select: () => ({
          where: () => ({
            executeTakeFirst: async () => row,
          }),
        }),
      }),
    };

    await upsertOverrides(db as never, 42, {
      overrides: { connectorTypes: ['CCS1'], usableRangeMiles: 210 },
    });

    expect(captured).toHaveLength(1);
    expect(captured[0]?.overrideConnectorTypes).toBe(JSON.stringify(['CCS1']));
    expect(captured[0]?.overrideUsableRangeMiles).toBe(210);
  });

  it('clears connector overrides with SQL null', async () => {
    const captured: Record<string, unknown>[] = [];
    const db = {
      updateTable: () => ({
        set: (update: Record<string, unknown>) => {
          captured.push(update);
          return {
            where: () => ({
              execute: async () => undefined,
            }),
          };
        },
      }),
      selectFrom: () => ({
        select: () => ({
          where: () => ({
            executeTakeFirst: async () => ({
              ...vehicleRow(),
              overrideConnectorTypes: null,
            }),
          }),
        }),
      }),
    };

    await upsertOverrides(db as never, 42, {
      overrides: { connectorTypes: null },
    });

    expect(captured[0]?.overrideConnectorTypes).toBeNull();
  });
});
