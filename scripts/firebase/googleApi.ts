import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';

export function getAccessToken(): string {
  const fromEnv = process.env.GOOGLE_ACCESS_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  const token = execFileSync('gcloud', ['auth', 'print-access-token'], {
    encoding: 'utf8',
  }).trim();
  assert(token, 'Missing Google access token');
  return token;
}

export async function googleRequest(
  url: string,
  init: RequestInit = {},
): Promise<{ ok: boolean; status: number; text: string }> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${getAccessToken()}`,
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    redirect: 'error',
  });
  return {
    ok: response.ok,
    status: response.status,
    text: await response.text(),
  };
}

export async function googleJson<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await googleRequest(url, init);
  assert(
    response.ok,
    `Google API ${init.method ?? 'GET'} ${url} failed (${response.status}): ${response.text}`,
  );
  return (response.text ? JSON.parse(response.text) : {}) as T;
}

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function pollUntil<T>(
  label: string,
  read: () => Promise<T>,
  done: (value: T) => boolean,
  failed: (value: T) => string | undefined,
  timeoutMs: number,
  intervalMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await read();
    const failure = failed(value);
    if (failure) throw new Error(`${label} failed: ${failure}`);
    if (done(value)) return value;
    await sleep(intervalMs);
  }
  throw new Error(`${label} timed out after ${timeoutMs}ms`);
}
