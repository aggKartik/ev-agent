import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { expect, it, vi } from 'vitest';
import { writeNdjson } from '#/server/modules/plan-runs/helpers/write-ndjson';
import type { PlanStreamEvent } from '#/shared/plan/contracts';

const event: PlanStreamEvent = {
  type: 'progress',
  percent: 5,
  label: 'Route preflight',
};

function fakeResponse(writeResult: boolean) {
  const response = new EventEmitter() as EventEmitter & {
    write: ReturnType<typeof vi.fn>;
    flush: ReturnType<typeof vi.fn>;
    destroyed: boolean;
    writableEnded: boolean;
  };
  response.destroyed = false;
  response.writableEnded = false;
  response.write = vi.fn(() => writeResult);
  response.flush = vi.fn();
  return response as typeof response & Response;
}

it('settles when the client closes after write returns false', async () => {
  const response = fakeResponse(false);
  const closing = new AbortController();
  let settled = false;
  const pending = writeNdjson(response, event, closing.signal).then(() => {
    settled = true;
  });

  await Promise.resolve();
  expect(settled).toBe(false);

  response.destroyed = true;
  closing.abort();
  response.emit('close');

  await pending;
  expect(settled).toBe(true);
  expect(response.flush).not.toHaveBeenCalled();
});

it('settles when the close signal aborts during a drain wait', async () => {
  const response = fakeResponse(false);
  const closing = new AbortController();
  const pending = writeNdjson(response, event, closing.signal);
  await Promise.resolve();
  closing.abort();
  await pending;
  expect(response.flush).not.toHaveBeenCalled();
});

it('skips writing when the client already left', async () => {
  const response = fakeResponse(true);
  const closing = new AbortController();
  closing.abort();
  await writeNdjson(response, event, closing.signal);
  expect(response.write).not.toHaveBeenCalled();
});

it('flushes after drain when the client stays connected', async () => {
  const response = fakeResponse(false);
  const closing = new AbortController();
  const pending = writeNdjson(response, event, closing.signal);
  response.emit('drain');
  await pending;
  expect(response.flush).toHaveBeenCalledOnce();
});

it('flushes immediately when write does not apply backpressure', async () => {
  const response = fakeResponse(true);
  const closing = new AbortController();
  await writeNdjson(response, event, closing.signal);
  expect(response.write).toHaveBeenCalledOnce();
  expect(response.flush).toHaveBeenCalledOnce();
});
