import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { ClerkClient } from '../clients/clerk.client';

/**
 * Look up the internal user for a given Clerk user id. If no row exists yet,
 * tries to attach `clerkUserId` to an existing row matched by email (when
 * `resolveEmail` returns a primary email). Otherwise inserts a new row.
 * Race-safe for concurrent first requests.
 */
@Injectable()
export class EnsureDriverCommand {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly clerk: ClerkClient,
  ) {}

  async execute({
    clerkUserId,
    resolveEmail,
  }: {
    clerkUserId: string;
    resolveEmail?: () => Promise<string | null>;
  }): Promise<{ id: number }> {
    const existing = await findUserByClerkId(this.db, clerkUserId);
    if (existing) return existing;

    const email = await (
      resolveEmail ?? (() => this.clerk.primaryEmail(clerkUserId))
    )();
    let insertEmail: string | undefined;
    if (email) {
      const linked = await tryLinkExistingByEmail(this.db, clerkUserId, email);
      if (linked) return linked;
      insertEmail = (await resolveInsertEmail(this.db, email)) ?? undefined;
    }

    await insertNewClerkUser(this.db, clerkUserId, insertEmail);

    return this.db
      .selectFrom('users')
      .select('id')
      .where('clerkUserId', '=', clerkUserId)
      .executeTakeFirstOrThrow();
  }
}

async function findUserByClerkId(
  db: Kysely<Database>,
  clerkUserId: string,
): Promise<{ id: number } | undefined> {
  return db
    .selectFrom('users')
    .select('id')
    .where('clerkUserId', '=', clerkUserId)
    .executeTakeFirst();
}

/**
 * Try to claim an unlinked existing user with this email by writing
 * `clerkUserId` onto their row. Returns the linked id, or `null` if there
 * is no email or no eligible row.
 */
async function tryLinkExistingByEmail(
  db: Kysely<Database>,
  clerkUserId: string,
  email: string,
): Promise<{ id: number } | null> {
  const linked = await db
    .updateTable('users')
    .set({ clerkUserId })
    .where('email', '=', email)
    .where('clerkUserId', 'is', null)
    .returning('id')
    .executeTakeFirst();
  return linked ?? null;
}

/**
 * Decide whether the new user row should carry the email column. Returns
 * `null` if email is already owned by someone else (so the INSERT must
 * skip it to avoid the unique-constraint violation).
 */
async function resolveInsertEmail(
  db: Kysely<Database>,
  email: string,
): Promise<string | null> {
  const claimed = await db
    .selectFrom('users')
    .select('id')
    .where('email', '=', email)
    .executeTakeFirst();
  return claimed ? null : email;
}

async function insertNewClerkUser(
  db: Kysely<Database>,
  clerkUserId: string,
  insertEmail: string | undefined,
): Promise<void> {
  try {
    await db
      .insertInto('users')
      .values({
        clerkUserId,
        ...(insertEmail ? { email: insertEmail } : {}),
      })
      .onConflict((oc) => oc.column('clerkUserId').doNothing())
      .execute();
  } catch (err) {
    // Defensive backstop for the TOCTOU window between the `claimed`
    // SELECT above and this INSERT: a concurrent request may have just
    // inserted a row with the same email. Retry once without the email
    // so the Clerk user still gets an internal row.
    if (!insertEmail || !isUniqueEmailViolation(err)) throw err;
    await db
      .insertInto('users')
      .values({ clerkUserId })
      .onConflict((oc) => oc.column('clerkUserId').doNothing())
      .execute();
  }
}

/** Postgres unique-violation (SQLSTATE 23505) on the `users_email_key` index. */
function isUniqueEmailViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { code?: unknown; constraint?: unknown; detail?: unknown };
  if (e.code !== '23505') return false;
  if (typeof e.constraint === 'string' && e.constraint.includes('email')) {
    return true;
  }
  if (typeof e.detail === 'string' && /\bemail\b/i.test(e.detail)) {
    return true;
  }
  return false;
}
