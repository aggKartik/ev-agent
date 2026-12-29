import type { Kysely } from 'kysely';
import { env } from '#/server/common/config/env';
import { createDb } from './createDb';
import type { Database } from './types';

declare global {
  var __kyselyDb__: Kysely<Database> | undefined;
}

let cached: Kysely<Database> | undefined;

function openDb(): Kysely<Database> {
  const connectionString = env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to open the database pool.');
  }

  const instance = createDb(connectionString);
  if (env.NODE_ENV !== 'production') {
    globalThis.__kyselyDb__ = instance;
  }
  return instance;
}

function getDb(): Kysely<Database> {
  cached ??= globalThis.__kyselyDb__ ?? openDb();
  return cached;
}

/**
 * Lazy singleton so importing this module during a production Vite build does
 * not open a pool before runtime secrets exist. Callers keep using `db`.
 */
export const db: Kysely<Database> = new Proxy({} as Kysely<Database>, {
  get(_target, property, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, property, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});
