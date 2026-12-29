import { CamelCasePlugin, Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import { postgresPoolConnection } from './postgresSsl';
import type { Database } from './types';

pg.types.setTypeParser(20, (value) => Number.parseInt(value, 10));

/** Migrations get a direct connection and can legitimately take longer than a request. */
export function createDb(
  connectionString: string,
  mode: 'runtime' | 'migration' = 'runtime',
) {
  const connection = postgresPoolConnection(connectionString);
  const pool = new pg.Pool({
    connectionString: connection.connectionString,
    ssl: connection.ssl,
    max: mode === 'runtime' ? 3 : 1,
    connectionTimeoutMillis: 10_000,
    query_timeout: mode === 'runtime' ? 15_000 : 120_000,
    idleTimeoutMillis: 10_000,
  });
  pool.on('error', (error) =>
    console.error('Idle PostgreSQL connection failed', error.name),
  );
  return new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
    plugins: [new CamelCasePlugin()],
  });
}
