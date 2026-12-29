import { problemSchema } from '#/shared/http/contracts';

export type ProblemDetails = {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  runId?: string;
};

export class HttpError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails | null;
  readonly body: unknown;

  constructor(args: {
    message: string;
    status: number;
    problem?: ProblemDetails | null;
    body?: unknown;
  }) {
    super(args.message);
    this.name = 'HttpError';
    this.status = args.status;
    this.problem = args.problem ?? null;
    this.body = args.body;
  }
}

export type ApiRequestOptions = {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** When true, a 204 or empty success body resolves to `undefined`. */
  allowEmpty?: boolean;
};

const JSON_CONTENT = /(?:^|\s|;)(?:application\/(?:[\w.+-]*\+)?json)\b/i;

function isJsonContentType(value: string | null): boolean {
  return value != null && JSON_CONTENT.test(value);
}

async function readBody(response: Response): Promise<{
  text: string;
  json: unknown;
  parsed: boolean;
}> {
  const text = await response.text();
  if (text.length === 0) return { text, json: undefined, parsed: false };
  if (!isJsonContentType(response.headers.get('content-type'))) {
    return { text, json: undefined, parsed: false };
  }
  try {
    return { text, json: JSON.parse(text) as unknown, parsed: true };
  } catch {
    return { text, json: undefined, parsed: false };
  }
}

function problemFrom(json: unknown): ProblemDetails | null {
  const parsed = problemSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

function httpErrorFromPayload(
  status: number,
  payload: { text: string; json: unknown; parsed: boolean },
): HttpError {
  const problem = payload.parsed ? problemFrom(payload.json) : null;
  return new HttpError({
    status,
    problem,
    body: payload.parsed ? payload.json : payload.text,
    message:
      problem?.detail ??
      (payload.text.trim() || `Request failed with status ${status}`),
  });
}

export async function throwIfNotOk(response: Response): Promise<void> {
  if (response.ok) return;
  throw httpErrorFromPayload(response.status, await readBody(response));
}

/**
 * Browser fetch helper for the candidate REST API.
 *
 * Checks status, parses JSON, accepts empty 204 bodies, surfaces Problem
 * Details, and fails closed on non-JSON error payloads. Callers pass
 * `AbortSignal` through to `fetch`. Mutations are never retried here.
 */
function requestHeaders(method: string, options: ApiRequestOptions): Headers {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has('Content-Type')) {
    headers.set(
      'Content-Type',
      method === 'PATCH' ? 'application/merge-patch+json' : 'application/json',
    );
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json, application/problem+json');
  }
  return headers;
}

function parseSuccessBody<T>(
  status: number,
  payload: { text: string; json: unknown; parsed: boolean },
  allowEmpty: boolean | undefined,
): T {
  if (payload.text.length === 0) {
    if (allowEmpty) return undefined as T;
    throw new HttpError({
      status,
      message: 'Expected a JSON response body.',
    });
  }
  if (!payload.parsed) {
    throw new HttpError({
      status,
      body: payload.text,
      message: 'Expected a JSON response body.',
    });
  }
  return payload.json as T;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const response = await fetch(path, {
    method,
    headers: requestHeaders(method, options),
    credentials: 'include',
    signal: options.signal,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await readBody(response);
  if (!response.ok) {
    throw httpErrorFromPayload(response.status, payload);
  }
  return parseSuccessBody(response.status, payload, options.allowEmpty);
}
