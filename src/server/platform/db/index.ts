import type { Kysely } from 'kysely';
import { env } from '#/lib/env';
import { createDb } from './createDb';
import type { Database } from './types';

declare global {
  var __kyselyDb__: Kysely<Database> | undefined;
}

export const db = globalThis.__kyselyDb__ ?? createDb(env.DATABASE_URL);

if (env.NODE_ENV !== 'production') {
  globalThis.__kyselyDb__ = db;
}
