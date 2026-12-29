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
      if (signal?.aborted) {
        throw new DOMException(
          'The planning stream was aborted.',
          'AbortError',
        );
      }
      const { done, value } = await reader.read();
      buffer += value ? decoder.decode(value, { stream: true }) : '';
      if (done) buffer += decoder.decode();

      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line.length > 0) yield parseLine(line);
        newline = buffer.indexOf('\n');
      }

      if (done) {
        const tail = buffer.trim();
        if (tail.length === 0) return;
        try {
          yield parseLine(tail);
          return;
        } catch (error) {
          if (error instanceof NdjsonParseError) {
            throw new NdjsonParseError(
              'The planning stream ended before a complete event.',
            );
          }
          throw error;
        }
      }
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
