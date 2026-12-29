import { logPlan, tracePlanStage } from '#/server/common/logging/planLog';
import { GetEvRouteQuery } from '#/server/modules/ev-routing/queries/get-ev-route.query';
import type { EvRoutePlan } from '#/server/modules/ev-routing/types';
import { TripPlannerService } from '#/server/modules/planner/trip-planner.service';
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
      () => new GetEvRouteQuery().execute({ request, signal }),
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
    () =>
      new TripPlannerService().run(request, emitAgentEvent, {
        signal,
        evRoutePlan,
      }),
    signal,
  );
}
