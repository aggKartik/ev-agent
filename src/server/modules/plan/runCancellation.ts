import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { DomainError } from '#/server/common/errors/domainError';
import {
  CancelPlanRunCommand,
  waitForCancellation,
} from '#/server/modules/plan-runs/commands/cancel-plan-run.command';
import { GetPlanRunStatusQuery } from '#/server/modules/plan-runs/queries/get-plan-run-status.query';
import type { PlanRunIdentity } from '#/server/modules/plan-runs/types/plan-run';
import { watchPlanRunCancellation } from '#/server/modules/plan-runs/watch-plan-run-cancellation';
import { getPlanRunStatus } from './runStore';

type RunIdentity = PlanRunIdentity;

/** Thin wrappers for callers that have not moved onto PlanRunExecutor. */
export async function stopWhenRunCanceled(
  db: Kysely<Database>,
  identity: RunIdentity,
  signal: AbortSignal,
  stop: AbortController,
) {
  await watchPlanRunCancellation(
    () => getPlanRunStatus(db, identity),
    identity,
    signal,
    stop,
  );
}

export async function waitForPlanCancellation(
  db: Kysely<Database>,
  identity: RunIdentity,
  requestSignal?: AbortSignal,
  current?: Awaited<ReturnType<typeof getPlanRunStatus>>,
) {
  return waitForCancellation(
    new GetPlanRunStatusQuery(db),
    identity,
    requestSignal,
    current,
  );
}

export async function cancelPlanRun(
  db: Kysely<Database>,
  identity: RunIdentity,
  requestSignal?: AbortSignal,
) {
  const status = await new CancelPlanRunCommand(
    db,
    new GetPlanRunStatusQuery(db),
  ).execute({ ...identity, requestSignal });
  if (status === 'canceling') {
    throw new DomainError(
      'TIMEOUT',
      'Trip cancellation could not be confirmed. Try again.',
    );
  }
}
