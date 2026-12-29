export type PlanSearch = {
  from: string | undefined;
};

export const dashboardPlanSearch: PlanSearch = {
  from: '/dashboard',
};

export function parsePlanSearch(search: Record<string, unknown>): PlanSearch {
  return {
    from: search.from === '/dashboard' ? '/dashboard' : undefined,
  };
}
