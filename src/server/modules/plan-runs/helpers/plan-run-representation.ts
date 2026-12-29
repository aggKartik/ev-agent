import type { PlanRun } from '#/shared/http/contracts';

const CANCELABLE = new Set(['pending', 'running', 'canceling']);

function planRunHref(runId: string) {
  return `/api/plan-runs/${runId}`;
}

export function planRunRepresentation(
  runId: string,
  status: NonNullable<PlanRun['status']>,
): PlanRun {
  const href = planRunHref(runId);
  const links: PlanRun['links'] = {
    self: { href, method: 'GET' },
  };
  if (status === 'pending') {
    links.execution = { href: `${href}/execution`, method: 'POST' };
  }
  if (CANCELABLE.has(status)) {
    links.cancellation = { href, method: 'PATCH' };
  }
  return { runId, status, links };
}

export function isCancelablePlanRunStatus(status: string) {
  return CANCELABLE.has(status);
}
