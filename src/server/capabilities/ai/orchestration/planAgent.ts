import type { EvRoutePlan } from '#/server/modules/ev-routing/types';
import { TripPlannerService } from '#/server/modules/planner/trip-planner.service';
import type {
  PlanRequest,
  PlanResult,
  PlanStreamEvent,
} from '#/shared/plan/contracts';

/**
 * Thin wrapper around TripPlannerService. Plan runs still call this function
 * while that module is converted.
 */
export async function runPlanAgent(
  request: PlanRequest,
  emit: (event: PlanStreamEvent) => void,
  opts: {
    signal?: AbortSignal;
    evRoutePlan?: EvRoutePlan;
  } = {},
): Promise<PlanResult> {
  return new TripPlannerService().run(request, emit, opts);
}
