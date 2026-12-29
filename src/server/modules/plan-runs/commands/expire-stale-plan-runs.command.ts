import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { ACTIVE_STATUSES, now, type PlanRunDb } from '../plan-run-clock';

/** Shared expire update used on its own and inside reserve/claim. */
export function expireStalePlanRuns(db: PlanRunDb) {
  return db
    .updateTable('planRuns')
    .set({ status: 'expired', payload: null, finishedAt: now })
    .where('status', 'in', ACTIVE_STATUSES)
    .where('leaseExpiresAt', '<=', now);
}

@Injectable()
export class ExpireStalePlanRunsCommand {
  constructor(private readonly db: Kysely<Database>) {}

  async execute(): Promise<void> {
    await expireStalePlanRuns(this.db).execute();
  }
}
