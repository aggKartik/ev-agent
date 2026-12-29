import { setTimeout as delay } from 'node:timers/promises';
import { logPlan } from '#/server/common/logging/planLog';
import type { PlanRunIdentity, PlanRunStatus } from './types/plan-run';

const CANCEL_CHECK_MS = 2_000;

export async function watchPlanRunCancellation(
  readStatus: () => Promise<PlanRunStatus | undefined>,
  identity: PlanRunIdentity,
  signal: AbortSignal,
  stop: AbortController,
) {
  try {
    while (!signal.aborted) {
      await delay(CANCEL_CHECK_MS, undefined, { signal });
      const status = await readStatus();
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
