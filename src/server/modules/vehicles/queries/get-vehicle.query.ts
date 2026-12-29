import { Injectable } from '@nestjs/common';
import { Kysely, type Transaction } from 'kysely';
import type { VehicleRow } from '#/server/capabilities/vehicles/domain/types';
import type { Database } from '#/server/common/database/types';
import { VEHICLE_COLUMNS } from '../helpers/vehicle-columns';

export type VehicleQueryDb = Kysely<Database> | Transaction<Database>;

/** Shared vehicle read used by the query and by commands that re-read inside a transaction. */
export async function readVehicleRow(
  db: VehicleQueryDb,
  userId: number,
): Promise<VehicleRow | null> {
  const row = await db
    .selectFrom('vehicles')
    .select([...VEHICLE_COLUMNS])
    .where('userId', '=', userId)
    .executeTakeFirst();
  return row ?? null;
}

@Injectable()
export class GetVehicleQuery {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({ userId }: { userId: number }): Promise<VehicleRow | null> {
    return readVehicleRow(this.db, userId);
  }
}
