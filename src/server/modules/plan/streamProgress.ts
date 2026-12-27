import { runPlanAgent } from '#/server/capabilities/ai/orchestration/planAgent';
import { computeEvRoute } from '#/server/capabilities/evRouting/domain/computeEvRoute';
import type { EvRoutePlan } from '#/server/capabilities/evRouting/domain/types';
import type { PlanRequest } from '#/shared/plan/contracts';
import type { ProgressEmitter } from './streamProgressEvents';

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
    evRoutePlan = await computeEvRoute(request, signal);
    signal.throwIfAborted();
    emitProgress(28, 'EV route prefetch done', 'EV corridor anchors ready.');
  } catch {
    signal.throwIfAborted();
    evRoutePlan = undefined;
    emitProgress(
      28,
      'EV route prefetch skipped',
      'Using fallback route tools.',
    );
  }

  signal.throwIfAborted();
  emitProgress(40, 'Agent started', 'Searching stops and chargers.');
  return runPlanAgent(request, emitAgentEvent, { signal, evRoutePlan });
}
