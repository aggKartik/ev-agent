import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import type { Database } from '#/server/common/database/types';
import type { UpsertOverridesInput } from '#/shared/vehicles/contracts';
import { readVehicleRow } from '../queries/get-vehicle.query';

/** Maps each input override field to the corresponding `vehicles` column. */
const OVERRIDE_COLUMN_BY_FIELD = {
  usableRangeMiles: 'overrideUsableRangeMiles',
  batteryCapacityKWh: 'overrideBatteryCapacityKwh',
  consumptionWhPerMile: 'overrideConsumptionWhPerMile',
  connectorTypes: 'overrideConnectorTypes',
} as const satisfies Record<
  keyof NonNullable<UpsertOverridesInput['overrides']>,
  string
>;

function applyOverrideColumns(
  update: Record<string, unknown>,
  overrides: UpsertOverridesInput['overrides'],
): void {
  if (!overrides) return;
  for (const [field, column] of Object.entries(OVERRIDE_COLUMN_BY_FIELD)) {
    if (field in overrides) {
      const value = (overrides as Record<string, unknown>)[field] ?? null;
      // node-pg encodes JS arrays as PostgreSQL array literals. The connector
      // override column is jsonb, so non-null arrays must be JSON text.
      update[column] =
        field === 'connectorTypes' && Array.isArray(value)
          ? JSON.stringify(value)
          : value;
    }
  }
}

function applyPreferenceColumns(
  update: Record<string, unknown>,
  preferences: UpsertOverridesInput['preferences'],
): void {
  if (!preferences) return;
  if (typeof preferences.targetArrivalSocPercent === 'number') {
    update.targetArrivalSocPercent = preferences.targetArrivalSocPercent;
  }
  if (typeof preferences.postChargeSocPercent === 'number') {
    update.postChargeSocPercent = preferences.postChargeSocPercent;
  }
}

/**
 * Apply a partial set of overrides + preferences. `null` clears an override
 * (caller should set it explicitly when the form value matches the catalog
 * — see `domain/diffOverrides.ts`).
 */
@Injectable()
export class UpdateVehicleCommand {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({
    userId,
    input,
  }: {
    userId: number;
    input: UpsertOverridesInput;
  }): Promise<VehicleRow | null> {
    const update: Record<string, unknown> = {};
    applyOverrideColumns(update, input.overrides);
    applyPreferenceColumns(update, input.preferences);

    // No fields actually changed (caller passed an empty diff) — short-circuit
    // so we don't bump `updatedAt` for nothing.
    if (Object.keys(update).length === 0) {
      return readVehicleRow(this.db, userId);
    }

    await this.db
      .updateTable('vehicles')
      .set((eb) => ({
        ...update,
        updatedAt: eb.fn('now'),
      }))
      .where('userId', '=', userId)
      .execute();

    return readVehicleRow(this.db, userId);
  }
}
