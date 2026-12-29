import { env } from '#/server/common/config/env';
import { logPlan } from '#/server/common/logging/planLog';

export function requireMapboxToken(capability: string): string {
  if (env.MAPBOX_TOKEN) return env.MAPBOX_TOKEN;
  logPlan('mapbox', 'failed', { reason: 'no_api_key' });
  throw new Error(
    `MAPBOX_TOKEN is not set. Configure it in .env to enable ${capability}.`,
  );
}

export async function fetchMapboxJson<T>(
  url: string,
  failureLabel: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error(failureLabel), {
      statusCode: response.status,
    });
  }
  return (await response.json()) as T;
}
