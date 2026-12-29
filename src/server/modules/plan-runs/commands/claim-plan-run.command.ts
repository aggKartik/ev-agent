import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import type { PlanRequest } from '#/shared/plan/contracts';
import {
  CLEANUP_GRACE_MS,
  leaseAfter,
  now,
  PLAN_RUN_TIMEOUT_MS,
  planRunsFor,
} from '../plan-run-clock';
import type { PlanRunIdentity } from '../types/plan-run';
import { expireStalePlanRuns } from './expire-stale-plan-runs.command';

@Injectable()
export class ClaimPlanRunCommand {
  constructor(private readonly db: Kysely<Database>) {}

  async execute(identity: PlanRunIdentity): Promise<PlanRequest | null> {
    await expireStalePlanRuns(this.db).execute();
    return this.db.transaction().execute(async (trx) => {
      const pending = await planRunsFor(trx, identity)
        .select('payload')
        .where('status', '=', 'pending')
        .where('leaseExpiresAt', '>', now)
        .forUpdate()
        .executeTakeFirst();
      if (!pending?.payload) return null;

      await trx
        .updateTable('planRuns')
        .set({
          status: 'running',
          payload: null,
          leaseExpiresAt: leaseAfter(PLAN_RUN_TIMEOUT_MS + CLEANUP_GRACE_MS),
        })
        .where('id', '=', identity.runId)
        .where('userId', '=', identity.userId)
        .execute();
      return pending.payload;
    });
  }
}
