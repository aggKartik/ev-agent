import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { now } from '../plan-run-clock';
import type {
  PlanRunIdentity,
  PlanRunOutcome,
  PlanRunStatus,
} from '../types/plan-run';

@Injectable()
export class FinishPlanRunCommand {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({
    userId,
    runId,
    outcome,
  }: PlanRunIdentity & { outcome: PlanRunOutcome }): Promise<
    PlanRunStatus | undefined
  > {
    const run = await this.db
      .updateTable('planRuns')
      .set((eb) => ({
        status: eb
          .case()
          .when('status', '=', 'canceling')
          .then('canceled' as const)
          .else(outcome)
          .end(),
        finishedAt: now,
      }))
      .where('id', '=', runId)
      .where('userId', '=', userId)
      .where('status', 'in', ['running', 'canceling'])
      .returning('status')
      .executeTakeFirst();
    return run?.status;
  }
}
