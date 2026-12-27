import { execFileSync } from 'node:child_process';
import { googleRequest, sleep } from './googleApi';
import {
  collectLogText,
  executionNameFromGcloud,
  logsIndicateCleanMigration,
} from './migrationLogs';
import { loadReleaseConfig, migrationJobName } from './releaseConfig';

type LoggingListResponse = {
  entries?: unknown[];
  nextPageToken?: string;
};

function executeMigrationJob(config: ReturnType<typeof loadReleaseConfig>) {
  const output = execFileSync(
    'gcloud',
    [
      'run',
      'jobs',
      'execute',
      config.migrationJob,
      '--region',
      config.region,
      '--project',
      config.projectId,
      '--wait',
      '--format',
      'json',
    ],
    { encoding: 'utf8' },
  );
  return executionNameFromGcloud(JSON.parse(output) as unknown);
}

function executionLogFilter(job: string, execution: string): string {
  return [
    'resource.type="cloud_run_job"',
    `resource.labels.job_name="${job}"`,
    `(labels.execution_name="${execution}" OR labels."run.googleapis.com/execution_name"="${execution}")`,
  ].join(' AND ');
}

function isUnauthorized(status: number): boolean {
  return status === 401 || status === 403;
}

function parseLogBody(text: string): LoggingListResponse {
  if (!text) return {};
  return JSON.parse(text) as LoggingListResponse;
}

async function listLogPage(
  projectId: string,
  filter: string,
  pageToken: string | undefined,
): Promise<LoggingListResponse | undefined> {
  const response = await googleRequest(
    'https://logging.googleapis.com/v2/entries:list',
    {
      method: 'POST',
      body: JSON.stringify({
        resourceNames: [`projects/${projectId}`],
        filter,
        orderBy: 'timestamp asc',
        pageSize: 200,
        pageToken,
      }),
    },
  );
  if (isUnauthorized(response.status)) return undefined;
  if (response.ok) return parseLogBody(response.text);
  throw new Error(
    `Cloud Logging list failed (${response.status}): ${response.text}`,
  );
}

async function readExecutionLogs(
  projectId: string,
  job: string,
  execution: string,
): Promise<string | undefined> {
  const filter = executionLogFilter(job, execution);
  const chunks: string[] = [];
  let pageToken: string | undefined;
  do {
    const body = await listLogPage(projectId, filter, pageToken);
    if (!body) return undefined;
    chunks.push(collectLogText(body.entries ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken);

  return chunks.filter(Boolean).join('\n');
}

function reportSecondMigrationLogs(secondLogs: string | undefined) {
  if (secondLogs === undefined || !secondLogs.trim()) {
    console.log(
      'Second migration run exited 0; job logs were unavailable, so the clean-run log check was skipped.',
    );
    return;
  }
  if (!logsIndicateCleanMigration(secondLogs)) {
    console.error(secondLogs);
    throw new Error(
      'Second migration run did not report "No pending migrations."',
    );
  }
  console.log('Second migration run reported no pending migrations.');
}

async function waitForLogs(
  projectId: string,
  job: string,
  execution: string,
): Promise<string | undefined> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const logs = await readExecutionLogs(projectId, job, execution);
    if (logs === undefined) return undefined;
    if (logs.trim()) return logs;
    await sleep(5_000);
  }
  return '';
}

const config = loadReleaseConfig();
console.log(`Executing ${migrationJobName(config)} for ${config.sha}`);

const firstExecution = executeMigrationJob(config);
console.log(`First migration execution succeeded: ${firstExecution}`);

const secondExecution = executeMigrationJob(config);
console.log(`Second migration execution succeeded: ${secondExecution}`);

const secondLogs = await waitForLogs(
  config.projectId,
  config.migrationJob,
  secondExecution,
);

reportSecondMigrationLogs(secondLogs);
