import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';

/**
 * Hard-delete the vehicle row. Used by `/onboarding?force=1` so re-running
 * setup starts from a clean slate. OAuth links survive (they live on
 * `oauth_accounts` keyed by `userId`, not on the vehicle).
 */
@Injectable()
export class DeleteVehicleCommand {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({ userId }: { userId: number }): Promise<void> {
    await this.db.deleteFrom('vehicles').where('userId', '=', userId).execute();
  }
}
