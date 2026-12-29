import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { Database, PlanRunTable } from '#/server/common/database/types';
import { DomainError } from '#/server/common/errors/domainError';
import type { PlanRequest } from '#/shared/plan/contracts';

const PENDING_LEASE_MS = 30_000;
const CLEANUP_GRACE_MS = 5_000;
const MAX_STARTS_PER_MINUTE = 5;
const MAX_PAYLOAD_BYTES = 16_384;
const ACTIVE_STATUSES = ['pending', 'running', 'canceling'] as const;

export const PLAN_RUN_TIMEOUT_MS = 90_000;

type RunIdentity = { userId: number; runId: string };
type RunOutcome = 'completed' | 'failed' | 'interrupted';
const now = sql<Date>`clock_timestamp()`;
const utcMidnight = sql<Date>`date_trunc('day', statement_timestamp(), 'UTC')`;

function leaseAfter(ms: number) {
  return sql<Date>`${now} + ${ms}::integer * interval '1 millisecond'`;
}

function planRunsFor(db: Kysely<Database>, { userId, runId }: RunIdentity) {
  return db
    .selectFrom('planRuns')
    .where('id', '=', runId)
    .where('userId', '=', userId);
}

export async function purgeExpiredPlanRuns(db: Kysely<Database>) {
  await db
    .updateTable('planRuns')
    .set({ status: 'expired', payload: null, finishedAt: now })
    .where('status', 'in', ACTIVE_STATUSES)
    .where('leaseExpiresAt', '<=', now)
    .execute();
}

async function checkLimits(
  db: Kysely<Database>,
  userId: number,
  dailyLimit: number,
) {
  const active = await db
    .selectFrom('planRuns')
    .select('id')
    .where('userId', '=', userId)
    .where('status', 'in', ACTIVE_STATUSES)
    .executeTakeFirst();
  if (active) {
    return {
      code: 'CONFLICT',
      message:
        'A trip plan is already active. Finish or cancel it before retrying.',
    } as const;
  }

  const recent = await db
    .selectFrom('planRuns')
    .select((eb) => eb.fn.countAll<number>().as('count'))
    .where('userId', '=', userId)
    .where(
      'createdAt',
      '>',
      sql<Date>`statement_timestamp() - interval '1 minute'`,
    )
    .executeTakeFirstOrThrow();
  if (recent.count >= MAX_STARTS_PER_MINUTE) {
    return {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many trip plans started. Try again in a minute.',
    } as const;
  }

  const today = await db
    .selectFrom('planRuns')
    .select((eb) => eb.fn.countAll<number>().as('count'))
    .where('createdAt', '>=', utcMidnight)
    .executeTakeFirstOrThrow();
  if (today.count >= dailyLimit) {
    return {
      code: 'TOO_MANY_REQUESTS',
      message: 'Trip planning reached its daily limit. Try again tomorrow.',
    } as const;
  }
}

export async function reservePlanRun(
  db: Kysely<Database>,
  userId: number,
  request: PlanRequest,
  dailyLimit: number,
) {
  const payload = JSON.stringify(request);
  if (Buffer.byteLength(payload) > MAX_PAYLOAD_BYTES) {
    throw new DomainError(
      'BAD_REQUEST',
      'Your trip plan request is too large.',
    );
  }

  const reservation = await db.transaction().execute(async (trx) => {
    await trx
      .selectFrom('users')
      .select('id')
      .where('id', '=', userId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    // Serialize the deployment-wide limit across users and pooled connections.
    await sql`select pg_advisory_xact_lock(hashtext(current_schema()), hashtext('plan_runs_daily_limit'))`.execute(
      trx,
    );
    await purgeExpiredPlanRuns(trx);
    const rejection = await checkLimits(trx, userId, dailyLimit);
    if (rejection) return { rejection };

    const runId = randomUUID();
    await trx
      .insertInto('planRuns')
      .values({
        id: runId,
        userId,
        status: 'pending',
        payload,
        leaseExpiresAt: leaseAfter(PENDING_LEASE_MS),
        finishedAt: null,
      })
      .execute();
    return { runId };
  });

  if (reservation.rejection) {
    throw new DomainError(
      reservation.rejection.code,
      reservation.rejection.message,
    );
  }
  return { runId: reservation.runId };
}

export async function claimPlanRun(
  db: Kysely<Database>,
  identity: RunIdentity,
): Promise<PlanRequest | null> {
  await purgeExpiredPlanRuns(db);
  return db.transaction().execute(async (trx) => {
    const pending = await planRunsFor(trx, identity)
      .select('payload')
      .where('status', '=', 'pending')
      .where('leaseExpiresAt', '>', now)
      .forUpdate()
      .executeTakeFirst();
    if (!pending?.payload) return null;

    await trx
      .updateTable('planRuns')
      .set({
        status: 'running',
        payload: null,
        leaseExpiresAt: leaseAfter(PLAN_RUN_TIMEOUT_MS + CLEANUP_GRACE_MS),
      })
      .where('id', '=', identity.runId)
      .where('userId', '=', identity.userId)
      .execute();
    return pending.payload;
  });
}

export async function getPlanRunStatus(
  db: Kysely<Database>,
  identity: RunIdentity,
) {
  const run = await planRunsFor(db, identity)
    .select('status')
    .executeTakeFirst();
  return run?.status;
}

/** Owner-scoped status after expiring stale leases. Missing and foreign IDs are indistinguishable. */
export async function getOwnedPlanRunStatus(
  db: Kysely<Database>,
  identity: RunIdentity,
) {
  await purgeExpiredPlanRuns(db);
  return getPlanRunStatus(db, identity);
}

export async function requestPlanCancellation(
  db: Kysely<Database>,
  { userId, runId }: RunIdentity,
) {
  const run = await db
    .updateTable('planRuns')
    .set((eb) => ({
      status: eb
        .case()
        .when('status', '=', 'pending')
        .then(sql<PlanRunTable['status']>`'canceled'`)
        .else(sql<PlanRunTable['status']>`'canceling'`)
        .end(),
      finishedAt: eb.case().when('status', '=', 'pending').then(now).end(),
      payload: null,
    }))
    .where('id', '=', runId)
    .where('userId', '=', userId)
    .where('status', 'in', ACTIVE_STATUSES)
    .returning('status')
    .executeTakeFirst();
  return run?.status;
}

export async function finishPlanRun(
  db: Kysely<Database>,
  { userId, runId }: RunIdentity,
  outcome: RunOutcome,
) {
  const run = await db
    .updateTable('planRuns')
    .set((eb) => ({
      status: eb
        .case()
        .when('status', '=', 'canceling')
        .then(sql<PlanRunTable['status']>`'canceled'`)
        .else(outcome)
        .end(),
      finishedAt: now,
    }))
    .where('id', '=', runId)
    .where('userId', '=', userId)
    .where('status', 'in', ['running', 'canceling'])
    .returning('status')
    .executeTakeFirst();
  return run?.status;
}
