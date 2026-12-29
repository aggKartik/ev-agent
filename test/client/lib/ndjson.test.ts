import { describe, expect, it } from 'vitest';
import {
  NdjsonParseError,
  readNdjsonLines,
  readPlanStreamEvents,
} from '#/client/lib/ndjson';
import { makePlanResult } from '#test/support/testFactories';

function streamFromChunks(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

async function collect<T>(iterable: AsyncGenerator<T>): Promise<T[]> {
  const values: T[] = [];
  for await (const value of iterable) values.push(value);
  return values;
}

describe('NDJSON reader', () => {
  it('reassembles fragmented UTF-8 and partial lines', async () => {
    const encoder = new TextEncoder();
    const line = `${JSON.stringify({ type: 'narration', message: 'Café stop' })}\n`;
    const bytes = encoder.encode(line);
    const split = Math.max(1, bytes.indexOf(0xc3) + 1);
    const body = streamFromChunks([
      bytes.slice(0, split),
      bytes.slice(split, split + 4),
      bytes.slice(split + 4),
    ]);
    await expect(collect(readNdjsonLines(body))).resolves.toEqual([
      { type: 'narration', message: 'Café stop' },
    ]);
  });

  it('parses planner events from NDJSON', async () => {
    const encoder = new TextEncoder();
    const result = makePlanResult();
    const body = streamFromChunks([
      encoder.encode('{"type":"progress","percent":10}\n'),
      encoder.encode(`${JSON.stringify({ type: 'result', result })}\n`),
    ]);
    const events = await collect(readPlanStreamEvents(body));
    expect(events[0]).toEqual({ type: 'progress', percent: 10 });
    expect(events[1]).toMatchObject({ type: 'result', result });
  });

  it('rejects early EOF with a partial line', async () => {
    const encoder = new TextEncoder();
    const body = streamFromChunks([encoder.encode('{"type":"narration"')]);
    await expect(collect(readNdjsonLines(body))).rejects.toBeInstanceOf(
      NdjsonParseError,
    );
  });

  it('rejects a stream that is already aborted', async () => {
    const encoder = new TextEncoder();
    const body = streamFromChunks([encoder.encode('{"ok":true}\n')]);
    const abort = new AbortController();
    abort.abort();
    await expect(
      collect(readNdjsonLines(body, abort.signal)),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('accepts a final complete event without a trailing newline', async () => {
    const encoder = new TextEncoder();
    const body = streamFromChunks([
      encoder.encode('{"type":"error","message":"stopped"}'),
    ]);
    await expect(collect(readPlanStreamEvents(body))).resolves.toEqual([
      { type: 'error', message: 'stopped' },
    ]);
  });
});
