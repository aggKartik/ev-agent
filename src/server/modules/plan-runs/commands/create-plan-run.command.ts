import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { DomainError } from '#/server/common/errors/domainError';
import type { PlanRequest } from '#/shared/plan/contracts';
import {
  ACTIVE_STATUSES,
  leaseAfter,
  MAX_PAYLOAD_BYTES,
  MAX_STARTS_PER_MINUTE,
  PENDING_LEASE_MS,
  type PlanRunDb,
  utcMidnight,
} from '../plan-run-clock';
import { expireStalePlanRuns } from './expire-stale-plan-runs.command';

async function checkLimits(db: PlanRunDb, userId: number, dailyLimit: number) {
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

@Injectable()
export class CreatePlanRunCommand {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({
    userId,
    request,
    dailyLimit,
  }: {
    userId: number;
    request: PlanRequest;
    dailyLimit: number;
  }): Promise<{ runId: string }> {
    const payload = JSON.stringify(request);
    if (Buffer.byteLength(payload) > MAX_PAYLOAD_BYTES) {
      throw new DomainError(
        'BAD_REQUEST',
        'Your trip plan request is too large.',
      );
    }

    const reservation = await this.db.transaction().execute(async (trx) => {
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
      await expireStalePlanRuns(trx).execute();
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
}
