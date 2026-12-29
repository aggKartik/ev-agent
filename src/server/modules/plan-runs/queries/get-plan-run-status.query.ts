import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { type PlanRunDb, planRunsFor } from '../plan-run-clock';
import type { PlanRunIdentity, PlanRunStatus } from '../types/plan-run';

/** Owner-scoped status read. Missing and foreign IDs are indistinguishable. */
export async function readPlanRunStatus(
  db: PlanRunDb,
  identity: PlanRunIdentity,
): Promise<PlanRunStatus | undefined> {
  const run = await planRunsFor(db, identity)
    .select('status')
    .executeTakeFirst();
  return run?.status;
}

@Injectable()
export class GetPlanRunStatusQuery {
  constructor(private readonly db: Kysely<Database>) {}

  async execute(identity: PlanRunIdentity): Promise<PlanRunStatus | undefined> {
    return readPlanRunStatus(this.db, identity);
  }
}
