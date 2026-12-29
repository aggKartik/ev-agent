import EventEmitter, { on } from 'node:events';
import { type TrackedEnvelope, tracked } from '@trpc/server';
import type { Kysely } from 'kysely';
import { runPlanAgentWithProgress } from '#/server/modules/plan/streamProgress';
import type { Database } from '#/server/platform/db/types';
import { logPlan, withPlanRun } from '#/server/platform/planLog';
import type {
  PlanRequest,
  PlanResult,
  PlanStreamEvent,
} from '#/shared/plan/contracts';
import { PLAN_START_PROGRESS_PERCENT } from '#/shared/plan/progress';
import { stopWhenRunCanceled } from './runCancellation';
import { claimPlanRun, finishPlanRun, PLAN_RUN_TIMEOUT_MS } from './runStore';
import {
  createProgressEmitter,
  PREFLIGHT_EVENTS,
} from './streamProgressEvents';

const INTERRUPTED_MESSAGE =
  'Trip planning was interrupted. Start a new plan to retry.';
const TIMEOUT_MESSAGE = 'Trip planning timed out. Try again.';
const FAILURE_MESSAGE = 'Trip planning failed. Try again.';
const CANCELED_MESSAGE = 'Trip planning was canceled.';

type RunIdentity = Parameters<typeof claimPlanRun>[1];
type Outcome =
  | { status: 'completed'; result: PlanResult }
  | { status: 'failed' | 'interrupted'; message: string };

function waitForAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    // Use an abort listener rather than waiting for an upstream provider to
    // settle before releasing a timed-out subscription.
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    signal.addEventListener('abort', () => reject(signal.reason), {
      once: true,
    });
  });
}

async function runWithDeadline(
  request: PlanRequest,
  signal: AbortSignal,
  timeout: AbortSignal,
  progress: ReturnType<typeof createProgressEmitter>,
): Promise<Outcome> {
  try {
    signal.throwIfAborted();
    const result = await Promise.race([
      waitForAbort(signal),
      runPlanAgentWithProgress({
        request,
        signal,
        emitProgress: (percent, label, detail) => {
          if (!signal.aborted) progress.emitProgress(percent, label, detail);
        },
        emitAgentEvent: (event) => {
          if (
            !signal.aborted &&
            event.type !== 'result' &&
            event.type !== 'error'
          ) {
            progress.emitAgentEvent(event);
          }
        },
      }),
    ]);
    return { status: 'completed', result };
  } catch (error) {
    if (timeout.aborted) {
      logPlan('execution', 'timeout');
      return { status: 'failed', message: TIMEOUT_MESSAGE };
    }
    if (signal.aborted) {
      return { status: 'interrupted', message: INTERRUPTED_MESSAGE };
    }
    logPlan('execution', 'failed', { error });
    return { status: 'failed', message: FAILURE_MESSAGE };
  }
}

async function executeClaimedRun({
  db,
  identity,
  request,
  closing,
  events,
}: {
  db: Kysely<Database>;
  identity: RunIdentity;
  request: PlanRequest;
  closing: AbortSignal;
  events: EventEmitter;
}): Promise<void> {
  const started = Date.now();
  logPlan('run', 'started');
  const stop = new AbortController();
  const timeout = AbortSignal.timeout(PLAN_RUN_TIMEOUT_MS);
  const signal = AbortSignal.any([closing, stop.signal, timeout]);
  const emit = (event: PlanStreamEvent) => events.emit('event', event);
  const progress = createProgressEmitter(emit);
  for (const event of PREFLIGHT_EVENTS) emit(event);
  progress.seedProgress(PLAN_START_PROGRESS_PERCENT);

  void stopWhenRunCanceled(db, identity, signal, stop);
  const outcome = await runWithDeadline(request, signal, timeout, progress);
  stop.abort();

  const status = await finishPlanRun(db, identity, outcome.status).catch(
    (error) => {
      logPlan('persist', 'failed', { error });
      return undefined;
    },
  );
  logPlan('run', status ?? 'interrupted', { durationMs: Date.now() - started });
  if (status === 'completed' && outcome.status === 'completed') {
    progress.emitAgentEvent({ type: 'result', result: outcome.result });
    return;
  }
  if (status === 'canceled') {
    emit({ type: 'error', message: CANCELED_MESSAGE });
    return;
  }
  const message =
    outcome.status === 'completed' ? INTERRUPTED_MESSAGE : outcome.message;
  emit({ type: 'error', message });
}

export async function* claimedPlanRunEvents(
  db: Kysely<Database>,
  identity: RunIdentity,
  request: PlanRequest,
  requestSignal?: AbortSignal,
): AsyncGenerator<PlanStreamEvent> {
  const { runId } = identity;
  if (requestSignal?.aborted) {
    await finishPlanRun(db, identity, 'interrupted').catch((error) => {
      logPlan('persist', 'failed', { error, runId });
    });
    yield {
      type: 'error',
      message: INTERRUPTED_MESSAGE,
    } satisfies PlanStreamEvent;
    return;
  }
  const closing = new AbortController();
  const signal = requestSignal
    ? AbortSignal.any([requestSignal, closing.signal])
    : closing.signal;
  const events = new EventEmitter();
  const iterator = on(events, 'event', { close: ['end'] });
  const done = withPlanRun(runId, () =>
    executeClaimedRun({
      db,
      identity,
      request,
      closing: signal,
      events,
    }),
  ).finally(() => events.emit('end'));

  try {
    for await (const [event] of iterator) {
      yield event as PlanStreamEvent;
    }
  } finally {
    closing.abort();
    await done;
  }
}

export async function* planRunStream(
  db: Kysely<Database>,
  identity: RunIdentity,
  requestSignal?: AbortSignal,
): AsyncGenerator<TrackedEnvelope<PlanStreamEvent>> {
  if (requestSignal?.aborted) return;
  const { runId } = identity;
  const request = await claimPlanRun(db, identity).catch((error) => {
    logPlan('claim', 'failed', { runId, error });
    return null;
  });
  if (!request) {
    logPlan('run', 'unclaimed', { runId });
    yield tracked('1', {
      type: 'error',
      message: INTERRUPTED_MESSAGE,
    } satisfies PlanStreamEvent);
    return;
  }

  let id = 0;
  for await (const event of claimedPlanRunEvents(
    db,
    identity,
    request,
    requestSignal,
  )) {
    id += 1;
    yield tracked(String(id), event);
  }
}
