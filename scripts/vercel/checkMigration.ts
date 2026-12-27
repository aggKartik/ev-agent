import { strict as assert } from 'node:assert';

// Pin the separately configured direct host. Forbid query parameters that
// could override the validated host, user or database in a pg connection URI.
const url = new URL(process.env.DATABASE_URL ?? '');
assert(['postgresql:', 'postgres:'].includes(url.protocol));
assert(
  url.hostname.endsWith('.neon.tech') && !url.hostname.includes('-pooler.'),
);
assert(url.hostname === process.env.NEON_DIRECT_HOST, 'Wrong Neon environment');
assert(
  url.pathname === '/ev_agent' &&
    url.username === 'ev_agent_migrator' &&
    url.password,
  'Expected migration login',
);
assert(!url.port || url.port === '5432');
assert(
  url.searchParams.size === 1 &&
    url.searchParams.get('sslmode') === 'verify-full',
  'Expected only sslmode=verify-full',
);
