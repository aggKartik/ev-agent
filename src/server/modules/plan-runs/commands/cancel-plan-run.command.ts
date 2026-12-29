import { setTimeout as delay } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { ACTIVE_STATUSES, now } from '../plan-run-clock';
import { GetPlanRunStatusQuery } from '../queries/get-plan-run-status.query';
import type { PlanRunIdentity, PlanRunStatus } from '../types/plan-run';

const CANCEL_RESPONSE_TIMEOUT_MS = 4_000;
const CANCEL_RESPONSE_CHECK_MS = 250;

/** Request cancellation without waiting. Pending runs finish immediately. */
export async function requestCancellation(
  db: Kysely<Database>,
  { userId, runId }: PlanRunIdentity,
): Promise<PlanRunStatus | undefined> {
  const run = await db
    .updateTable('planRuns')
    .set((eb) => ({
      status: eb
        .case()
        .when('status', '=', 'pending')
        .then('canceled' as const)
        .else('canceling' as const)
        .end(),
      finishedAt: eb.case().when('status', '=', 'pending').then(now).end(),
      payload: null,
    }))
    .where('id', '=', runId)
    .where('userId', '=', userId)
    .where('status', 'in', ACTIVE_STATUSES)
    .returning('status')
    .executeTakeFirst();
  return run?.status;
}

export async function waitForCancellation(
  getPlanRunStatus: GetPlanRunStatusQuery,
  identity: PlanRunIdentity,
  requestSignal?: AbortSignal,
  current?: PlanRunStatus,
) {
  const timeout = AbortSignal.timeout(CANCEL_RESPONSE_TIMEOUT_MS);
  const signal = requestSignal
    ? AbortSignal.any([timeout, requestSignal])
    : timeout;
  let status = current ?? (await getPlanRunStatus.execute(identity));
  while (status === 'canceling' && !signal.aborted) {
    await delay(CANCEL_RESPONSE_CHECK_MS, undefined, { signal }).catch(
      () => {},
    );
    if (!signal.aborted) status = await getPlanRunStatus.execute(identity);
  }
  return status;
}

@Injectable()
export class CancelPlanRunCommand {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly getPlanRunStatus: GetPlanRunStatusQuery,
  ) {}

  async execute({
    userId,
    runId,
    requestSignal,
    current,
  }: PlanRunIdentity & {
    requestSignal?: AbortSignal;
    current?: PlanRunStatus;
  }): Promise<PlanRunStatus | undefined> {
    const requested = await requestCancellation(this.db, { userId, runId });
    if (requested !== 'canceling') return requested;
    return waitForCancellation(
      this.getPlanRunStatus,
      { userId, runId },
      requestSignal,
      current ?? requested,
    );
  }
}
