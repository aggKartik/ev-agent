import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { FinishPlanRunCommand } from '#/server/modules/plan-runs/commands/finish-plan-run.command';
import { PlanRunExecutor } from '#/server/modules/plan-runs/plan-run-executor.service';
import { GetPlanRunStatusQuery } from '#/server/modules/plan-runs/queries/get-plan-run-status.query';
import type { PlanRunIdentity } from '#/server/modules/plan-runs/types/plan-run';
import type { PlanRequest, PlanStreamEvent } from '#/shared/plan/contracts';

/** Thin wrapper around PlanRunExecutor for callers that have not moved yet. */
export async function* claimedPlanRunEvents(
  db: Kysely<Database>,
  identity: PlanRunIdentity,
  request: PlanRequest,
  requestSignal?: AbortSignal,
): AsyncGenerator<PlanStreamEvent> {
  const executor = new PlanRunExecutor(
    new FinishPlanRunCommand(db),
    new GetPlanRunStatusQuery(db),
  );
  yield* executor.claimedEvents({
    ...identity,
    request,
    requestSignal,
  });
}
