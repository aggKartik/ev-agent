import { afterEach, expect, it, vi } from 'vitest';
import { tracePlanStage, withPlanRun } from '#/server/common/logging/planLog';

afterEach(() => {
  vi.restoreAllMocks();
});

it('keeps overlapping provider calls correlated across awaits', async () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  await Promise.all(
    ['first', 'second'].map((runId) =>
      withPlanRun(runId, () =>
        tracePlanStage('mapbox.places', async () => {
          await Promise.resolve();
          return 'private result';
        }),
      ),
    ),
  );
  const entries = info.mock.calls.map(([line]) => JSON.parse(line));
  for (const runId of ['first', 'second']) {
    expect(entries.filter((entry) => entry.runId === runId)).toEqual([
      {
        component: 'planner',
        runId,
        stage: 'mapbox.places',
        outcome: 'started',
      },
      {
        component: 'planner',
        runId,
        stage: 'mapbox.places',
        outcome: 'completed',
        durationMs: expect.any(Number),
      },
    ]);
  }
});

it('extracts HTTP status from a retry without leaking custom names or bodies', async () => {
  const failure = vi.spyOn(console, 'error').mockImplementation(() => {});
  const error = Object.assign(new Error('private'), {
    name: 'AI_RetryError',
    lastError: Object.assign(new Error('private'), {
      name: 'private',
      statusCode: 503,
      responseBody: 'private',
    }),
  });
  await expect(
    withPlanRun('run', () =>
      tracePlanStage('gemini.stream', () => Promise.reject(error)),
    ),
  ).rejects.toBe(error);
  expect(JSON.parse(failure.mock.calls[0][0])).toEqual({
    component: 'planner',
    runId: 'run',
    stage: 'gemini.stream',
    outcome: 'failed',
    durationMs: expect.any(Number),
    errorTypes: ['AI_RetryError', 'UnknownError'],
    httpStatus: 503,
  });
});
