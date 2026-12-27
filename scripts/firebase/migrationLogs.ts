const CLEAN_SECOND_RUN = 'No pending migrations.';

export function collectLogText(entries: unknown): string {
  if (!Array.isArray(entries)) return '';
  return entries
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return '';
      const record = entry as {
        textPayload?: unknown;
        jsonPayload?: { message?: unknown };
      };
      if (typeof record.textPayload === 'string') return record.textPayload;
      if (typeof record.jsonPayload?.message === 'string') {
        return record.jsonPayload.message;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

export function logsIndicateCleanMigration(logText: string): boolean {
  return logText.includes(CLEAN_SECOND_RUN);
}

export function executionNameFromGcloud(payload: unknown): string {
  assertExecutionPayload(payload);
  const record = payload as {
    metadata?: { name?: unknown };
    name?: unknown;
  };
  const name =
    (typeof record.metadata?.name === 'string' && record.metadata.name) ||
    (typeof record.name === 'string' && record.name) ||
    '';
  const execution = name.split('/').pop() ?? '';
  if (!execution) {
    throw new Error('Cloud Run job execution name missing from gcloud output');
  }
  return execution;
}

function assertExecutionPayload(payload: unknown): asserts payload is object {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Cloud Run job execution output was not an object');
  }
}
