import { describe, expect, it } from 'vitest';
import {
  collectLogText,
  executionNameFromGcloud,
  logsIndicateCleanMigration,
} from './migrationLogs';

describe('collectLogText', () => {
  it('joins text and JSON log payloads', () => {
    expect(
      collectLogText([
        { textPayload: 'migration "001" executed successfully' },
        { jsonPayload: { message: 'No pending migrations.' } },
      ]),
    ).toBe('migration "001" executed successfully\nNo pending migrations.');
  });
});

describe('logsIndicateCleanMigration', () => {
  it('requires the clean second-run marker', () => {
    expect(logsIndicateCleanMigration('No pending migrations.')).toBe(true);
    expect(logsIndicateCleanMigration('migration failed')).toBe(false);
  });
});

describe('executionNameFromGcloud', () => {
  it('reads the execution ID from gcloud JSON', () => {
    expect(
      executionNameFromGcloud({
        metadata: {
          name: 'projects/p/locations/us-east4/jobs/migrate/executions/migrate-abc',
        },
      }),
    ).toBe('migrate-abc');
  });

  it('rejects output without an execution name', () => {
    expect(() => executionNameFromGcloud({})).toThrow();
  });
});
