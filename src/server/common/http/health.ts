import { type Kysely, sql } from 'kysely';
import { db } from '#/server/common/database';
import type { Database } from '#/server/common/database/types';
import { PRIVATE_NO_STORE } from '#/server/common/http/privateCache';

/** Render HTTP health checks fail if the handler takes longer than 5 seconds. */
const HEALTH_TIMEOUT_MS = 4_000;

export async function pingDatabase(
  database: Kysely<Database> = db,
): Promise<void> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      sql`select 1`.execute(database),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error('database health check timed out'));
        }, HEALTH_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

export async function healthResponse(
  ping: () => Promise<void> = pingDatabase,
): Promise<Response> {
  try {
    await ping();
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': PRIVATE_NO_STORE } },
    );
  } catch {
    return Response.json(
      { ok: false },
      {
        status: 503,
        headers: { 'Cache-Control': PRIVATE_NO_STORE },
      },
    );
  }
}
