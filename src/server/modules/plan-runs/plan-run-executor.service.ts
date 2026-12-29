import EventEmitter, { on } from 'node:events';
import { Injectable } from '@nestjs/common';
import { logPlan, withPlanRun } from '#/server/common/logging/planLog';
import type {
  PlanRequest,
  PlanResult,
  PlanStreamEvent,
} from '#/shared/plan/contracts';
import { PLAN_START_PROGRESS_PERCENT } from '#/shared/plan/progress';
import { FinishPlanRunCommand } from './commands/finish-plan-run.command';
import {
  createProgressEmitter,
  PREFLIGHT_EVENTS,
} from './helpers/stream-progress-events';
import { PLAN_RUN_TIMEOUT_MS } from './plan-run-clock';
import { GetPlanRunStatusQuery } from './queries/get-plan-run-status.query';
import { runPlanAgentWithProgress } from './stream-progress';
import type { PlanRunIdentity } from './types/plan-run';
import { watchPlanRunCancellation } from './watch-plan-run-cancellation';

const INTERRUPTED_MESSAGE =
  'Trip planning was interrupted. Start a new plan to retry.';
const TIMEOUT_MESSAGE = 'Trip planning timed out. Try again.';
const FAILURE_MESSAGE = 'Trip planning failed. Try again.';
const CANCELED_MESSAGE = 'Trip planning was canceled.';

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

/** Runs a claimed plan, streams progress, and watches for cancellation. */
@Injectable()
export class PlanRunExecutor {
  constructor(
    private readonly finishPlanRun: FinishPlanRunCommand,
    private readonly getPlanRunStatus: GetPlanRunStatusQuery,
  ) {}

  async *claimedEvents({
    userId,
    runId,
    request,
    requestSignal,
  }: PlanRunIdentity & {
    request: PlanRequest;
    requestSignal?: AbortSignal;
  }): AsyncGenerator<PlanStreamEvent> {
    const identity = { userId, runId };
    if (requestSignal?.aborted) {
      await this.finishPlanRun
        .execute({ ...identity, outcome: 'interrupted' })
        .catch((error) => {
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
      this.executeClaimedRun({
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

  private async executeClaimedRun({
    identity,
    request,
    closing,
    events,
  }: {
    identity: PlanRunIdentity;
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

    void watchPlanRunCancellation(
      () => this.getPlanRunStatus.execute(identity),
      identity,
      signal,
      stop,
    );
    const outcome = await runWithDeadline(request, signal, timeout, progress);
    stop.abort();

    const status = await this.finishPlanRun
      .execute({ ...identity, outcome: outcome.status })
      .catch((error) => {
        logPlan('persist', 'failed', { error });
        return undefined;
      });
    logPlan('run', status ?? 'interrupted', {
      durationMs: Date.now() - started,
    });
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
}
