import { type Kysely, sql } from 'kysely';
import type { Database } from '../types';

const active = sql<boolean>`status in ('pending', 'running', 'canceling')`;

export async function up(db: Kysely<Database>): Promise<void> {
  await db.schema
    .createTable('plan_runs')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'integer', (column) =>
      column.references('users.id').onDelete('cascade').notNull(),
    )
    .addColumn('status', 'text', (column) => column.notNull())
    .addColumn('payload', 'jsonb')
    .addColumn('created_at', 'timestamptz', (column) =>
      column.notNull().defaultTo(sql`clock_timestamp()`),
    )
    .addColumn('lease_expires_at', 'timestamptz', (column) => column.notNull())
    .addColumn('finished_at', 'timestamptz')
    .addCheckConstraint(
      'plan_runs_payload_only_while_pending',
      sql`(status = 'pending') = (payload is not null)`,
    )
    .addCheckConstraint(
      'plan_runs_valid_status',
      sql`status in ('pending', 'running', 'canceling', 'completed', 'failed', 'canceled', 'interrupted', 'expired')`,
    )
    .execute();

  await db.schema
    .createIndex('plan_runs_one_active_per_user')
    .unique()
    .on('plan_runs')
    .column('user_id')
    .where(active)
    .execute();

  await db.schema
    .createIndex('plan_runs_active_lease_expires_at')
    .on('plan_runs')
    .column('lease_expires_at')
    .where(active)
    .execute();

  await db.schema
    .createIndex('plan_runs_user_id_created_at')
    .on('plan_runs')
    .columns(['user_id', 'created_at'])
    .execute();

  await db.schema
    .createIndex('plan_runs_created_at')
    .on('plan_runs')
    .column('created_at')
    .execute();
}

export async function down(db: Kysely<Database>): Promise<void> {
  await db.schema.dropTable('plan_runs').ifExists().execute();
}
