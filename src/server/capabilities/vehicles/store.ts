import type { Kysely, Transaction } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { DeleteVehicleCommand } from '#/server/modules/vehicles/commands/delete-vehicle.command';
import { SaveVehicleIdentityCommand } from '#/server/modules/vehicles/commands/save-vehicle-identity.command';
import { UpdateVehicleCommand } from '#/server/modules/vehicles/commands/update-vehicle.command';
import { GetVehicleQuery } from '#/server/modules/vehicles/queries/get-vehicle.query';
import { HasVehicleQuery } from '#/server/modules/vehicles/queries/has-vehicle.query';
import type {
  CompleteOnboardingInput,
  UpsertOverridesInput,
} from '#/shared/vehicles/contracts';
import type { VehicleRow } from './domain/types';

export type VehicleStoreDb = Kysely<Database> | Transaction<Database>;

/**
 * Thin wrappers around the vehicles commands and queries. Other modules still
 * call these functions while they are converted.
 */

export async function getVehicle(
  db: VehicleStoreDb,
  userId: number,
): Promise<VehicleRow | null> {
  return new GetVehicleQuery(db as Kysely<Database>).execute({ userId });
}

export async function hasVehicle(
  db: Kysely<Database>,
  userId: number,
): Promise<boolean> {
  return new HasVehicleQuery(db).execute({ userId });
}

export async function completeOnboardingAtomic(
  db: Kysely<Database>,
  userId: number,
  input: CompleteOnboardingInput,
): Promise<{ vehicle: VehicleRow; created: boolean }> {
  return new SaveVehicleIdentityCommand(db).execute({ userId, input });
}

export async function upsertOverrides(
  db: VehicleStoreDb,
  userId: number,
  input: UpsertOverridesInput,
): Promise<VehicleRow | null> {
  return new UpdateVehicleCommand(db as Kysely<Database>).execute({
    userId,
    input,
  });
}

export async function deleteVehicle(
  db: VehicleStoreDb,
  userId: number,
): Promise<void> {
  return new DeleteVehicleCommand(db as Kysely<Database>).execute({ userId });
}
