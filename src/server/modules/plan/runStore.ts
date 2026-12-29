import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { requestCancellation } from '#/server/modules/plan-runs/commands/cancel-plan-run.command';
import { ClaimPlanRunCommand } from '#/server/modules/plan-runs/commands/claim-plan-run.command';
import { CreatePlanRunCommand } from '#/server/modules/plan-runs/commands/create-plan-run.command';
import {
  ExpireStalePlanRunsCommand,
  expireStalePlanRuns,
} from '#/server/modules/plan-runs/commands/expire-stale-plan-runs.command';
import { FinishPlanRunCommand } from '#/server/modules/plan-runs/commands/finish-plan-run.command';
import {
  GetPlanRunStatusQuery,
  readPlanRunStatus,
} from '#/server/modules/plan-runs/queries/get-plan-run-status.query';
import type {
  PlanRunIdentity,
  PlanRunOutcome,
} from '#/server/modules/plan-runs/types/plan-run';
import type { PlanRequest } from '#/shared/plan/contracts';

type RunIdentity = PlanRunIdentity;
type RunOutcome = PlanRunOutcome;

/** Thin wrappers for callers that have not moved onto the plan-runs commands. */
export async function purgeExpiredPlanRuns(db: Kysely<Database>) {
  await new ExpireStalePlanRunsCommand(db).execute();
}

export async function reservePlanRun(
  db: Kysely<Database>,
  userId: number,
  request: PlanRequest,
  dailyLimit: number,
) {
  return new CreatePlanRunCommand(db).execute({ userId, request, dailyLimit });
}

export async function claimPlanRun(
  db: Kysely<Database>,
  identity: RunIdentity,
): Promise<PlanRequest | null> {
  return new ClaimPlanRunCommand(db).execute(identity);
}

export async function getPlanRunStatus(
  db: Kysely<Database>,
  identity: RunIdentity,
) {
  return readPlanRunStatus(db, identity);
}

export async function getOwnedPlanRunStatus(
  db: Kysely<Database>,
  identity: RunIdentity,
) {
  await expireStalePlanRuns(db).execute();
  return new GetPlanRunStatusQuery(db).execute(identity);
}

export async function requestPlanCancellation(
  db: Kysely<Database>,
  identity: RunIdentity,
) {
  return requestCancellation(db, identity);
}

export async function finishPlanRun(
  db: Kysely<Database>,
  identity: RunIdentity,
  outcome: RunOutcome,
) {
  return new FinishPlanRunCommand(db).execute({ ...identity, outcome });
}
