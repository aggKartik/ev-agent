import { type Kysely, sql, type Transaction } from 'kysely';
import type { Database } from '#/server/common/database/types';
import type { PlanRunIdentity } from './types/plan-run';

export const PENDING_LEASE_MS = 30_000;
export const CLEANUP_GRACE_MS = 5_000;
export const MAX_STARTS_PER_MINUTE = 5;
export const MAX_PAYLOAD_BYTES = 16_384;
export const ACTIVE_STATUSES = ['pending', 'running', 'canceling'] as const;
export const PLAN_RUN_TIMEOUT_MS = 90_000;

export type PlanRunDb = Kysely<Database> | Transaction<Database>;

/** Database clock so every server instance agrees on lease arithmetic. */
export const now = sql<Date>`clock_timestamp()`;
export const utcMidnight = sql<Date>`date_trunc('day', statement_timestamp(), 'UTC')`;

export function leaseAfter(ms: number) {
  return sql<Date>`${now} + ${ms}::integer * interval '1 millisecond'`;
}

export function planRunsFor(db: PlanRunDb, { userId, runId }: PlanRunIdentity) {
  return db
    .selectFrom('planRuns')
    .where('id', '=', runId)
    .where('userId', '=', userId);
}
