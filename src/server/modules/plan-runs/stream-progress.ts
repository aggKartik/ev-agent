import { runPlanAgent } from '#/server/capabilities/ai/orchestration/planAgent';
import { computeEvRoute } from '#/server/capabilities/evRouting/domain/computeEvRoute';
import type { EvRoutePlan } from '#/server/capabilities/evRouting/domain/types';
import { logPlan, tracePlanStage } from '#/server/common/logging/planLog';
import type { PlanRequest } from '#/shared/plan/contracts';
import type { ProgressEmitter } from './helpers/stream-progress-events';

export async function runPlanAgentWithProgress({
  emitAgentEvent,
  emitProgress,
  request,
  signal,
}: {
  request: PlanRequest;
  signal: AbortSignal;
} & Pick<ProgressEmitter, 'emitAgentEvent' | 'emitProgress'>) {
  signal.throwIfAborted();
  let evRoutePlan: EvRoutePlan | undefined;
  try {
    evRoutePlan = await tracePlanStage(
      'prefetch',
      () => computeEvRoute(request, signal),
      signal,
    );
    signal.throwIfAborted();
    emitProgress(28, 'EV route prefetch done', 'EV corridor anchors ready.');
  } catch {
    signal.throwIfAborted();
    logPlan('prefetch', 'fallback');
    evRoutePlan = undefined;
    emitProgress(
      28,
      'EV route prefetch skipped',
      'Using fallback route tools.',
    );
  }

  signal.throwIfAborted();
  emitProgress(40, 'Agent started', 'Searching stops and chargers.');
  return tracePlanStage(
    'agent',
    () => runPlanAgent(request, emitAgentEvent, { signal, evRoutePlan }),
    signal,
  );
}
