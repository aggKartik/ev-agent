import { afterEach, describe, expect, it, vi } from 'vitest';
import { makePlanResult } from '#/shared/plan/testFactories';
import {
  cancelPlanRunRequest,
  getMe,
  getTeslaFleet,
  reservePlanRun,
} from './api';
import { p1Fixtures } from './p1Fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('REST callers against P1 fixtures', () => {
  it('reads GET /api/me', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        expect(path).toBe('/api/me');
        return new Response(JSON.stringify(p1Fixtures.profile), {
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    await expect(getMe()).resolves.toEqual(p1Fixtures.profile);
  });

  it('refreshes Tesla fleet with fresh=true', async () => {
    const fetchMock = vi.fn(async (path: string) => {
      expect(path).toBe('/api/me/tesla/vehicles?fresh=true');
      return new Response(JSON.stringify(p1Fixtures.fleet), {
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(getTeslaFleet({ fresh: true })).resolves.toEqual(
      p1Fixtures.fleet,
    );
  });

  it('reserves a plan run on 201', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(JSON.stringify(p1Fixtures.planRun(runId)), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    await expect(reservePlanRun(makePlanResult().request)).resolves.toEqual(
      p1Fixtures.planRun(runId),
    );
  });

  it('cancels a run with the P1 cancel body', async () => {
    const fetchMock = vi.fn(async (_path: string, init?: RequestInit) => {
      expect(init?.method).toBe('PATCH');
      expect(init?.body).toBe(JSON.stringify({ status: 'canceled' }));
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await cancelPlanRunRequest('11111111-1111-4111-8111-111111111111');
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
