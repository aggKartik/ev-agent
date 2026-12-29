import {
  type PlanStreamEvent,
  planStreamEventSchema,
} from '#/shared/plan/contracts';

export class NdjsonParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NdjsonParseError';
  }
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line) as unknown;
  } catch {
    throw new NdjsonParseError('The planning stream sent invalid JSON.');
  }
}

/**
 * Incremental NDJSON reader. Splits UTF-8 safely, holds partial lines,
 * and yields one JSON value per complete line. Does not reconnect.
 */
function throwIfAborted(signal?: AbortSignal) {
  if (!signal?.aborted) return;
  throw new DOMException('The planning stream was aborted.', 'AbortError');
}

function appendDecodedChunk(
  buffer: string,
  decoder: TextDecoder,
  value: Uint8Array | undefined,
  done: boolean,
) {
  const next = buffer + (value ? decoder.decode(value, { stream: true }) : '');
  return done ? next + decoder.decode() : next;
}

function takeCompleteLines(buffer: string): { lines: string[]; rest: string } {
  const lines: string[] = [];
  let rest = buffer;
  let newline = rest.indexOf('\n');
  while (newline !== -1) {
    const line = rest.slice(0, newline).trim();
    rest = rest.slice(newline + 1);
    if (line.length > 0) lines.push(line);
    newline = rest.indexOf('\n');
  }
  return { lines, rest };
}

function parseFinalTail(buffer: string): unknown | undefined {
  const tail = buffer.trim();
  if (tail.length === 0) return undefined;
  try {
    return parseLine(tail);
  } catch (error) {
    if (error instanceof NdjsonParseError) {
      throw new NdjsonParseError(
        'The planning stream ended before a complete event.',
      );
    }
    throw error;
  }
}

export async function* readNdjsonLines(
  body: ReadableStream<Uint8Array> | null,
  signal?: AbortSignal,
): AsyncGenerator<unknown> {
  if (!body) {
    throw new NdjsonParseError('The planning stream ended before any data.');
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const abort = () => {
    void reader.cancel();
  };
  signal?.addEventListener('abort', abort, { once: true });

  try {
    while (true) {
      throwIfAborted(signal);
      const { done, value } = await reader.read();
      buffer = appendDecodedChunk(buffer, decoder, value, done);
      const taken = takeCompleteLines(buffer);
      buffer = taken.rest;
      for (const line of taken.lines) yield parseLine(line);
      if (!done) continue;
      const tail = parseFinalTail(buffer);
      if (tail !== undefined) yield tail;
      return;
    }
  } finally {
    signal?.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}

export async function* readPlanStreamEvents(
  body: ReadableStream<Uint8Array> | null,
  signal?: AbortSignal,
): AsyncGenerator<PlanStreamEvent> {
  for await (const value of readNdjsonLines(body, signal)) {
    const parsed = planStreamEventSchema.safeParse(value);
    if (!parsed.success) {
      throw new NdjsonParseError('The planning stream sent an unknown event.');
    }
    yield parsed.data;
  }
}
