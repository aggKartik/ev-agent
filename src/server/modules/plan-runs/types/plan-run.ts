import type { PlanRunTable } from '#/server/common/database/types';

export type PlanRunIdentity = { userId: number; runId: string };

export type PlanRunOutcome = 'completed' | 'failed' | 'interrupted';

export type PlanRunStatus = PlanRunTable['status'];
