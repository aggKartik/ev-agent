/**
 * Build a `pg` pool SSL config from a Postgres URL.
 *
 * Local Docker URLs omit `sslmode` and stay unencrypted. Hosted Cloud SQL
 * URLs use `sslmode=require` against a private IP; node-pg 8 treats that as
 * certificate verification unless we opt into libpq semantics, and Cloud SQL
 * certificates do not match a `10.x` host. `sslmode=require` therefore
 * encrypts without hostname verification. `verify-full` keeps verification.
 *
 * `sslmode` is stripped from the URL passed to `pg` because a connection
 * string ssl parameter replaces any explicit `ssl` object.
 */
export function postgresSslConfig(
  connectionString: string,
): false | { rejectUnauthorized: boolean } {
  let sslmode: string | null = null;
  try {
    sslmode = new URL(connectionString).searchParams.get('sslmode');
  } catch {
    return false;
  }

  if (!sslmode || sslmode === 'disable') return false;
  if (sslmode === 'verify-full' || sslmode === 'verify-ca') {
    return { rejectUnauthorized: true };
  }
  return { rejectUnauthorized: false };
}

export function postgresPoolConnection(connectionString: string): {
  connectionString: string;
  ssl: false | { rejectUnauthorized: boolean };
} {
  const ssl = postgresSslConfig(connectionString);
  try {
    const url = new URL(connectionString);
    url.searchParams.delete('sslmode');
    return { connectionString: url.toString(), ssl };
  } catch {
    return { connectionString, ssl };
  }
}
