import { describe, expect, it } from 'vitest';
import {
  postgresPoolConnection,
  postgresSslConfig,
} from '#/server/common/database/postgresSsl';

describe('postgresSslConfig', () => {
  it('leaves local Docker URLs without TLS', () => {
    expect(
      postgresSslConfig(
        'postgresql://postgres:postgres@localhost:5432/ev_agent', // pragma: allowlist secret
      ),
    ).toBe(false);
  });

  it('encrypts Cloud SQL private-IP URLs with sslmode=require', () => {
    expect(
      postgresSslConfig(
        'postgresql://ev_agent_app:secret@10.8.0.3:5432/ev_agent?sslmode=require', // pragma: allowlist secret
      ),
    ).toEqual({ rejectUnauthorized: false });
  });

  it('keeps certificate verification for sslmode=verify-full', () => {
    expect(
      postgresSslConfig(
        'postgresql://ev_agent_migrator:secret@10.8.0.3:5432/ev_agent?sslmode=verify-full', // pragma: allowlist secret
      ),
    ).toEqual({ rejectUnauthorized: true });
  });
});

describe('postgresPoolConnection', () => {
  it('strips sslmode so pg uses the explicit ssl object', () => {
    const connection = postgresPoolConnection(
      'postgresql://ev_agent_app:secret@10.8.0.3:5432/ev_agent?sslmode=require', // pragma: allowlist secret
    );
    expect(connection.connectionString).not.toContain('sslmode=');
    expect(connection.ssl).toEqual({ rejectUnauthorized: false });
  });
});
