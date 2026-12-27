import { describe, expect, it } from 'vitest';
import {
  appHostingParent,
  loadReleaseConfig,
  migrationImageUri,
  parseGitSha,
  parseReleaseEnvironment,
  releaseResourceId,
} from './releaseConfig';

describe('parseReleaseEnvironment', () => {
  it('accepts preview and production', () => {
    expect(parseReleaseEnvironment('preview')).toBe('preview');
    expect(parseReleaseEnvironment('production')).toBe('production');
  });

  it('rejects other values', () => {
    expect(() => parseReleaseEnvironment('proof')).toThrow();
  });
});

describe('parseGitSha', () => {
  it('accepts a 40-character SHA', () => {
    expect(parseGitSha('0123456789abcdef0123456789abcdef01234567')).toBe(
      '0123456789abcdef0123456789abcdef01234567',
    );
  });

  it('rejects a short value', () => {
    expect(() => parseGitSha('abc')).toThrow();
  });
});

describe('loadReleaseConfig', () => {
  it('builds App Hosting and resource IDs from environment values', () => {
    const config = loadReleaseConfig({
      FIREBASE_ENVIRONMENT: 'preview',
      GCP_PROJECT_ID: 'ev-agent-preview',
      GCP_REGION: 'us-east4',
      APP_HOSTING_BACKEND_ID: 'ev-agent',
      MIGRATION_JOB_NAME: 'ev-agent-migrate',
      GITHUB_SHA: '0123456789abcdef0123456789abcdef01234567',
    });

    expect(appHostingParent(config)).toBe(
      'projects/ev-agent-preview/locations/us-east4/backends/ev-agent',
    );
    expect(releaseResourceId('build', config.sha, '12345')).toBe(
      'build-0123456789ab-12345',
    );
    expect(migrationImageUri(config.projectId, config.region, config.sha)).toBe(
      'us-east4-docker.pkg.dev/ev-agent-preview/ev-agent/migrate:0123456789abcdef0123456789abcdef01234567',
    );
  });
});
