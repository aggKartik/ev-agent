import { describe, expect, it } from 'vitest';
import { assertCloudSqlMigrationUrl } from './checkMigration';

const validUrl =
  'postgresql://ev_agent_migrator:secret@10.8.0.3:5432/ev_agent?sslmode=require';

describe('assertCloudSqlMigrationUrl', () => {
  it('accepts the expected private Cloud SQL migrator URL', () => {
    expect(() =>
      assertCloudSqlMigrationUrl(validUrl, '10.8.0.3'),
    ).not.toThrow();
  });

  it('accepts sslmode=verify-full', () => {
    expect(() =>
      assertCloudSqlMigrationUrl(
        'postgresql://ev_agent_migrator:secret@10.8.0.3:5432/ev_agent?sslmode=verify-full',
        '10.8.0.3',
      ),
    ).not.toThrow();
  });

  it('rejects a Neon host or the wrong private IP', () => {
    expect(() =>
      assertCloudSqlMigrationUrl(
        'postgresql://ev_agent_migrator:secret@ep-example.neon.tech:5432/ev_agent?sslmode=require',
        '10.8.0.3',
      ),
    ).toThrow();
    expect(() => assertCloudSqlMigrationUrl(validUrl, '10.9.0.4')).toThrow();
  });

  it('rejects the app login, missing TLS, and extra query parameters', () => {
    expect(() =>
      assertCloudSqlMigrationUrl(
        'postgresql://ev_agent_app:secret@10.8.0.3:5432/ev_agent?sslmode=require',
        '10.8.0.3',
      ),
    ).toThrow();
    expect(() =>
      assertCloudSqlMigrationUrl(
        'postgresql://ev_agent_migrator:secret@10.8.0.3:5432/ev_agent',
        '10.8.0.3',
      ),
    ).toThrow();
    expect(() =>
      assertCloudSqlMigrationUrl(
        'postgresql://ev_agent_migrator:secret@10.8.0.3:5432/ev_agent?sslmode=require&host=evil',
        '10.8.0.3',
      ),
    ).toThrow();
  });
});
