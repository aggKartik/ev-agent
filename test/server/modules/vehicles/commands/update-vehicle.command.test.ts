import type { Kysely } from 'kysely';
import { describe, expect, it } from 'vitest';
import type { Database } from '#/server/common/database/types';
import { UpdateVehicleCommand } from '#/server/modules/vehicles/commands/update-vehicle.command';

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

function captureUpdate(
  row: ReturnType<typeof vehicleRow> | Record<string, unknown>,
) {
  const captured: Record<string, unknown>[] = [];
  const db = {
    updateTable: () => ({
      set: (
        update:
          | Record<string, unknown>
          | ((eb: { fn: (name: string) => string }) => Record<string, unknown>),
      ) => {
        captured.push(
          typeof update === 'function'
            ? update({ fn: (name) => `${name}()` })
            : update,
        );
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
  return { captured, db: db as unknown as Kysely<Database> };
}

describe('UpdateVehicleCommand', () => {
  it('binds connector overrides as JSON for the jsonb column', async () => {
    const { captured, db } = captureUpdate(vehicleRow());

    await new UpdateVehicleCommand(db).execute({
      userId: 42,
      input: {
        overrides: { connectorTypes: ['CCS1'], usableRangeMiles: 210 },
      },
    });

    expect(captured).toHaveLength(1);
    expect(captured[0]?.overrideConnectorTypes).toBe(JSON.stringify(['CCS1']));
    expect(captured[0]?.overrideUsableRangeMiles).toBe(210);
  });

  it('clears connector overrides with SQL null', async () => {
    const { captured, db } = captureUpdate({
      ...vehicleRow(),
      overrideConnectorTypes: null,
    });

    await new UpdateVehicleCommand(db).execute({
      userId: 42,
      input: { overrides: { connectorTypes: null } },
    });

    expect(captured[0]?.overrideConnectorTypes).toBeNull();
  });
});
