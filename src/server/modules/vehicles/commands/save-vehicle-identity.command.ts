import { Injectable } from '@nestjs/common';
import { Kysely, type Transaction } from 'kysely';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import type { Database } from '#/server/common/database/types';
import {
  PLAN_DEFAULT_POST_CHARGE_SOC_PERCENT,
  PLAN_DEFAULT_TARGET_ARRIVAL_SOC_PERCENT,
} from '#/shared/plan/constants';
import type { CompleteOnboardingInput } from '#/shared/vehicles/contracts';
import { readVehicleRow } from '../queries/get-vehicle.query';

/**
 * Insert the **Driver**'s vehicle row at the end of onboarding, or update
 * make/model/year/vin/`tesla_vehicle_id` when a row already exists (dashboard
 * **Re-run setup** keeps the row so the user is still "onboarded"). SOC targets
 * and overrides are not reset on conflict.
 */
async function completeOnboarding(
  db: Transaction<Database>,
  userId: number,
  input: CompleteOnboardingInput,
): Promise<VehicleRow> {
  await db
    .insertInto('vehicles')
    .values({
      userId,
      make: input.make,
      model: input.model,
      year: input.year,
      vin: input.vin ?? null,
      teslaVehicleId: input.teslaVehicleId ?? null,
      targetArrivalSocPercent: PLAN_DEFAULT_TARGET_ARRIVAL_SOC_PERCENT,
      postChargeSocPercent: PLAN_DEFAULT_POST_CHARGE_SOC_PERCENT,
      overrideUsableRangeMiles: null,
      overrideBatteryCapacityKwh: null,
      overrideConsumptionWhPerMile: null,
      overrideConnectorTypes: null,
    })
    .onConflict((oc) =>
      oc.column('userId').doUpdateSet((eb) => ({
        make: input.make,
        model: input.model,
        year: input.year,
        vin: input.vin ?? null,
        teslaVehicleId: input.teslaVehicleId ?? null,
        updatedAt: eb.fn('now'),
      })),
    )
    .execute();

  const row = await readVehicleRow(db, userId);
  if (!row) {
    throw new Error(
      'completeOnboarding: vehicle row missing after upsert; check FK or migrations',
    );
  }
  return row;
}

/**
 * Insert or replace Fleet identity while holding the Driver's user row lock so
 * concurrent first-time selections cannot both observe a missing vehicle.
 * SOC preferences and overrides stay intact on replacement.
 */
@Injectable()
export class SaveVehicleIdentityCommand {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({
    userId,
    input,
  }: {
    userId: number;
    input: CompleteOnboardingInput;
  }): Promise<{ vehicle: VehicleRow; created: boolean }> {
    return this.db.transaction().execute(async (trx) => {
      await trx
        .selectFrom('users')
        .select('id')
        .where('id', '=', userId)
        .forUpdate()
        .executeTakeFirst();

      const existing = await readVehicleRow(trx, userId);
      const vehicle = await completeOnboarding(trx, userId, input);
      return { vehicle, created: existing === null };
    });
  }
}
