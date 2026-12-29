import { setTimeout as delay } from 'node:timers/promises';
import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { DomainError } from '#/server/common/errors/domainError';
import { logPlan } from '#/server/common/logging/planLog';
import { getPlanRunStatus, requestPlanCancellation } from './runStore';

const CANCEL_CHECK_MS = 2_000;
const CANCEL_RESPONSE_TIMEOUT_MS = 4_000;
const CANCEL_RESPONSE_CHECK_MS = 250;
type RunIdentity = Parameters<typeof getPlanRunStatus>[1];

export async function stopWhenRunCanceled(
  db: Kysely<Database>,
  identity: RunIdentity,
  signal: AbortSignal,
  stop: AbortController,
) {
  try {
    while (!signal.aborted) {
      await delay(CANCEL_CHECK_MS, undefined, { signal });
      const status = await getPlanRunStatus(db, identity);
      if (status !== 'running') {
        stop.abort();
        return;
      }
    }
  } catch (error) {
    // Losing the ability to check cancellation must stop upstream work.
    if (!signal.aborted) {
      logPlan('cancellation_check', 'failed', { error, runId: identity.runId });
      stop.abort();
    }
  }
}

export async function waitForPlanCancellation(
  db: Kysely<Database>,
  identity: RunIdentity,
  requestSignal?: AbortSignal,
  current?: Awaited<ReturnType<typeof getPlanRunStatus>>,
) {
  const timeout = AbortSignal.timeout(CANCEL_RESPONSE_TIMEOUT_MS);
  const signal = requestSignal
    ? AbortSignal.any([timeout, requestSignal])
    : timeout;
  let status = current ?? (await getPlanRunStatus(db, identity));
  while (status === 'canceling' && !signal.aborted) {
    await delay(CANCEL_RESPONSE_CHECK_MS, undefined, { signal }).catch(
      () => {},
    );
    if (!signal.aborted) status = await getPlanRunStatus(db, identity);
  }
  return status;
}

export async function cancelPlanRun(
  db: Kysely<Database>,
  identity: RunIdentity,
  requestSignal?: AbortSignal,
) {
  const requested = await requestPlanCancellation(db, identity);
  const status =
    requested === 'canceling'
      ? await waitForPlanCancellation(db, identity, requestSignal, requested)
      : requested;
  if (status === 'canceling') {
    throw new DomainError(
      'TIMEOUT',
      'Trip cancellation could not be confirmed. Try again.',
    );
  }
}
