import { AsyncLocalStorage } from 'node:async_hooks';

const currentRun = new AsyncLocalStorage<string>();

export function withPlanRun<T>(runId: string, work: () => T): T {
  return currentRun.run(runId, work);
}

type Fields = {
  runId?: string;
  durationMs?: number;
  httpStatus?: number;
  reason?: string;
  model?: string;
  count?: number;
  error?: unknown;
};

const errorNames = new Set([
  'Error',
  'TypeError',
  'SyntaxError',
  'TimeoutError',
  'AbortError',
  'ZodError',
  'DomainError',
  'AI_APICallError',
  'AI_RetryError',
  'AI_NoObjectGeneratedError',
  'AI_NoOutputGeneratedError',
  'AI_JSONParseError',
  'AI_TypeValidationError',
  'AI_InvalidToolInputError',
  'AI_LoadAPIKeyError',
  'AI_InvalidResponseDataError',
]);

function getHttpStatus(error: Error) {
  if ('statusCode' in error && typeof error.statusCode === 'number') {
    return error.statusCode;
  }
}

// SDK messages, stacks, URLs and response bodies can contain the entire trip.
function errorFields(error: unknown) {
  if (!error) return {};
  const chain: string[] = [];
  let httpStatus: number | undefined;
  let cause: unknown = error;
  while (cause instanceof Error && chain.length < 4) {
    chain.push(errorNames.has(cause.name) ? cause.name : 'UnknownError');
    httpStatus ??= getHttpStatus(cause);
    cause = 'lastError' in cause ? cause.lastError : cause.cause;
  }
  return { errorTypes: chain.length ? chain : ['UnknownError'], httpStatus };
}

export function logPlan(stage: string, outcome: string, fields: Fields = {}) {
  const {
    runId = currentRun.getStore(),
    error,
    durationMs,
    reason,
    model,
    count,
  } = fields;
  const details = errorFields(error);
  const line = JSON.stringify({
    component: 'planner',
    runId,
    stage,
    outcome,
    durationMs,
    reason,
    model,
    count,
    errorTypes: details.errorTypes,
    httpStatus: fields.httpStatus ?? details.httpStatus,
  });
  if (outcome === 'failed') console.error(line);
  else if (outcome === 'fallback' || outcome === 'timeout') console.warn(line);
  else console.info(line);
}

export async function tracePlanStage<T>(
  stage: string,
  work: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const started = Date.now();
  logPlan(stage, 'started');
  try {
    const value = await work();
    logPlan(stage, 'completed', { durationMs: Date.now() - started });
    return value;
  } catch (error) {
    logPlan(stage, signal?.aborted ? 'aborted' : 'failed', {
      durationMs: Date.now() - started,
      error,
    });
    throw error;
  }
}
