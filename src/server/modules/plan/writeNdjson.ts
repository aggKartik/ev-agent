import type { Response } from 'express';
import type { PlanStreamEvent } from '#/shared/plan/contracts';

function clientLeft(response: Response, signal: AbortSignal) {
  return signal.aborted || response.destroyed || response.writableEnded;
}

function waitForDrainOrDisconnect(
  response: Response,
  signal: AbortSignal,
): Promise<void> {
  if (clientLeft(response, signal)) return Promise.resolve();
  return new Promise((resolve) => {
    const settle = () => {
      response.off('drain', settle);
      response.off('close', settle);
      signal.removeEventListener('abort', settle);
      resolve();
    };
    response.once('drain', settle);
    response.once('close', settle);
    signal.addEventListener('abort', settle, { once: true });
    if (clientLeft(response, signal)) settle();
  });
}

/**
 * Writes one NDJSON event. When `write` applies backpressure, waits for
 * `drain` unless the client disconnects first.
 */
export async function writeNdjson(
  response: Response,
  event: PlanStreamEvent,
  signal: AbortSignal,
) {
  if (clientLeft(response, signal)) return;
  const line = `${JSON.stringify(event)}\n`;
  if (!response.write(line)) {
    await waitForDrainOrDisconnect(response, signal);
  }
  if (clientLeft(response, signal)) return;
  const flush = (response as Response & { flush?: () => void }).flush;
  flush?.();
}
