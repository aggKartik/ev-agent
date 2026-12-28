import { clerkClient } from '@clerk/express';
import type { Kysely } from 'kysely';
import type { Database } from '#/server/platform/db/types';

/**
 * The user directory re-exports helpers for Clerk linking and profile fields.
 * Route guards may import `#/server/users/requireVehicle` alone.
 *
 * The `users` table is our internal source of truth; everything else (OAuth
 * accounts, vehicles, etc.) joins into `users.id`. External identity providers
 * (Clerk today, anything else tomorrow) resolve into a user row via helpers here.
 */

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

/**
 * Look up the internal user for a given Clerk user id. If no row exists yet,
 * tries to attach `clerkUserId` to an existing row matched by email (when
 * `resolveEmail` returns a primary email). Otherwise inserts a new row.
 * Race-safe for concurrent first requests.
 */
export async function getOrLinkUserByClerkId(
  db: Kysely<Database>,
  clerkUserId: string,
  resolveEmail: () => Promise<string | null>,
): Promise<{ id: number }> {
  const existing = await findUserByClerkId(db, clerkUserId);
  if (existing) return existing;

  const email = await resolveEmail();
  let insertEmail: string | undefined;
  if (email) {
    const linked = await tryLinkExistingByEmail(db, clerkUserId, email);
    if (linked) return linked;
    insertEmail = (await resolveInsertEmail(db, email)) ?? undefined;
  }

  await insertNewClerkUser(db, clerkUserId, insertEmail);

  return db
    .selectFrom('users')
    .select('id')
    .where('clerkUserId', '=', clerkUserId)
    .executeTakeFirstOrThrow();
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

async function readClerkUser(clerkUserId: string) {
  try {
    return await clerkClient.users.getUser(clerkUserId);
  } catch {
    throw new ClerkProfileError();
  }
}

export class ClerkProfileError extends Error {}

/** Only a verified primary address can establish ownership of a legacy row. */
export async function resolveClerkPrimaryEmail(
  clerkUserId: string,
): Promise<string | null> {
  const user = await readClerkUser(clerkUserId);
  const primary = user.emailAddresses.find(
    (email) => email.id === user.primaryEmailAddressId,
  );
  return primary?.verification?.status === 'verified'
    ? primary.emailAddress
    : null;
}

export async function resolveClerkFirstName(
  clerkUserId: string,
): Promise<string | null> {
  const user = await readClerkUser(clerkUserId);
  return (
    user.firstName?.trim() || user.fullName?.trim().split(/\s+/)[0] || null
  );
}

export async function setClerkUserFirstName(
  clerkUserId: string,
  firstName: string,
): Promise<void> {
  try {
    await clerkClient.users.updateUser(clerkUserId, { firstName });
  } catch {
    throw new ClerkProfileError();
  }
}
