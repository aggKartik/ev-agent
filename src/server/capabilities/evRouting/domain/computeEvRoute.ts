import { GetEvRouteQuery } from '#/server/modules/ev-routing/queries/get-ev-route.query';
import type { EvRoutePlan } from '#/server/modules/ev-routing/types';
import type { PlanRequest } from '#/shared/plan/contracts';

/**
 * Thin wrapper around GetEvRouteQuery. Plan runs still call this function
 * while that module is converted.
 */
export async function computeEvRoute(
  request: PlanRequest,
  signal?: AbortSignal,
): Promise<EvRoutePlan> {
  return new GetEvRouteQuery().execute({ request, signal });
}
