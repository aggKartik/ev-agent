import { strict as assert } from 'node:assert';

export type FirebaseReleaseEnvironment = 'preview' | 'production';

export type FirebaseReleaseConfig = {
  environment: FirebaseReleaseEnvironment;
  projectId: string;
  region: string;
  backendId: string;
  migrationJob: string;
  sha: string;
};

const ENVIRONMENTS = new Set<FirebaseReleaseEnvironment>([
  'preview',
  'production',
]);

export function parseReleaseEnvironment(
  value: string | undefined,
): FirebaseReleaseEnvironment {
  assert(
    value === 'preview' || value === 'production',
    'environment must be preview or production',
  );
  return value;
}

export function parseGitSha(value: string | undefined): string {
  assert(
    value && /^[0-9a-f]{40}$/.test(value),
    'Expected a 40-character git SHA',
  );
  return value;
}

export function loadReleaseConfig(
  env: NodeJS.ProcessEnv = process.env,
): FirebaseReleaseConfig {
  const environment = parseReleaseEnvironment(env.FIREBASE_ENVIRONMENT);
  const projectId = env.GCP_PROJECT_ID ?? '';
  const region = env.GCP_REGION || 'us-east4';
  const backendId = env.APP_HOSTING_BACKEND_ID || 'ev-agent';
  const migrationJob = env.MIGRATION_JOB_NAME || 'ev-agent-migrate';
  const sha = parseGitSha(env.GITHUB_SHA);

  assert(projectId, 'Missing GCP_PROJECT_ID');
  assert(region, 'Missing GCP_REGION');
  assert(backendId, 'Missing APP_HOSTING_BACKEND_ID');
  assert(migrationJob, 'Missing MIGRATION_JOB_NAME');
  assert(ENVIRONMENTS.has(environment));

  return { environment, projectId, region, backendId, migrationJob, sha };
}

export function appHostingParent(config: FirebaseReleaseConfig): string {
  return `projects/${config.projectId}/locations/${config.region}/backends/${config.backendId}`;
}

export function migrationJobName(config: FirebaseReleaseConfig): string {
  return `projects/${config.projectId}/locations/${config.region}/jobs/${config.migrationJob}`;
}

export function migrationImageUri(
  projectId: string,
  region: string,
  sha: string,
): string {
  return `${region}-docker.pkg.dev/${projectId}/ev-agent/migrate:${sha}`;
}

export function releaseResourceId(prefix: string, sha: string, runId: string) {
  const id = `${prefix}-${sha.slice(0, 12)}-${runId}`.toLowerCase();
  assert(
    /^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/.test(id),
    `Invalid App Hosting resource id ${id}`,
  );
  return id;
}
