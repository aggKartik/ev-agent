import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';

const TLS_MODES = new Set(['require', 'verify-full']);

/**
 * Pin the Cloud SQL private host. Forbid query parameters that could
 * override the validated host, user or database in a pg connection URI.
 */
export function assertCloudSqlMigrationUrl(
  databaseUrl: string | undefined,
  expectedHost: string | undefined,
) {
  assert(databaseUrl, 'DATABASE_URL is required');
  assert(expectedHost, 'CLOUD_SQL_PRIVATE_HOST is required');

  const url = new URL(databaseUrl);
  assert(['postgresql:', 'postgres:'].includes(url.protocol));
  assert.equal(url.hostname, expectedHost, 'Wrong Cloud SQL private host');
  assert(
    url.pathname === '/ev_agent' &&
      url.username === 'ev_agent_migrator' &&
      url.password,
    'Expected migration login',
  );
  assert(!url.port || url.port === '5432');
  assert.equal(
    url.searchParams.size,
    1,
    'Expected only sslmode=require or sslmode=verify-full',
  );
  const sslmode = url.searchParams.get('sslmode');
  assert(
    sslmode !== null && TLS_MODES.has(sslmode),
    'Expected sslmode=require or sslmode=verify-full',
  );
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  assertCloudSqlMigrationUrl(
    process.env.DATABASE_URL ?? process.env.MIGRATION_DATABASE_URL,
    process.env.CLOUD_SQL_PRIVATE_HOST,
  );
}
