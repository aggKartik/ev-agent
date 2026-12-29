import type { Response } from 'express';

export function abortWhenClientLeaves(response: Response) {
  const closing = new AbortController();
  const onClose = () => {
    // `close` also fires after a completed response. Only a premature drop
    // should stop upstream work.
    if (!response.writableEnded) closing.abort();
  };
  response.on('close', onClose);
  if (response.destroyed && !response.writableEnded) closing.abort();
  return {
    signal: closing.signal,
    dispose: () => response.off('close', onClose),
  };
}

export function clientAlreadyGone(response: Response, signal: AbortSignal) {
  return signal.aborted || response.destroyed || response.writableEnded;
}

export function endOpenResponse(response: Response) {
  if (response.writableEnded || response.destroyed) return;
  response.end();
}
