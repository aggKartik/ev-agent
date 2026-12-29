import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelPlanRunRequest,
  getMe,
  getTeslaFleet,
  getTeslaLocation,
  getTeslaNavigationCapability,
  getTeslaSuggestion,
  getVehicle,
  requestTeslaNavigation,
  reservePlanRun,
} from '#/client/lib/api';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { makePlanResult } from '#test/support/testFactories';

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

  it('maps a missing saved vehicle to an empty read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        expect(path).toBe('/api/me/vehicle');
        return new Response(
          JSON.stringify({
            type: 'https://ev-agent.com/problems/vehicle-not-found',
            title: 'Not Found',
            status: 404,
            detail: 'No vehicle is saved.',
            code: 'VEHICLE_NOT_FOUND',
          }),
          {
            status: 404,
            headers: { 'content-type': 'application/problem+json' },
          },
        );
      }),
    );
    await expect(getVehicle()).resolves.toEqual({
      vehicle: null,
      profile: null,
    });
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

  it('calls the Nest Tesla location, suggestion, and navigation paths', async () => {
    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        seen.push(`${init?.method ?? 'GET'} ${path}`);
        if (path === '/api/me/tesla/vehicle-location') {
          return new Response(JSON.stringify(p1Fixtures.location), {
            headers: { 'content-type': 'application/json' },
          });
        }
        if (path === '/api/me/tesla/vehicle-suggestion') {
          return new Response(
            JSON.stringify({ linked: true, vehicle: p1Fixtures.suggestion }),
            { headers: { 'content-type': 'application/json' } },
          );
        }
        if (path === '/api/me/tesla/navigation-capabilities') {
          return new Response(JSON.stringify(p1Fixtures.navigationCapability), {
            headers: { 'content-type': 'application/json' },
          });
        }
        if (path === '/api/me/tesla/navigation-requests') {
          return new Response(
            JSON.stringify({
              sent: true,
              vehicleDisplayName: 'Blue 3',
              vinSuffix: '0001',
              stopCount: 2,
              command: 'navigation_waypoints_request',
            }),
            { headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response('unexpected', { status: 500 });
      }),
    );

    await expect(getTeslaLocation()).resolves.toEqual(p1Fixtures.location);
    await expect(getTeslaSuggestion()).resolves.toEqual({
      linked: true,
      vehicle: p1Fixtures.suggestion,
    });
    await expect(getTeslaNavigationCapability()).resolves.toEqual(
      p1Fixtures.navigationCapability,
    );
    await expect(
      requestTeslaNavigation({ result: makePlanResult() }),
    ).resolves.toMatchObject({ sent: true });
    expect(seen).toEqual([
      'GET /api/me/tesla/vehicle-location',
      'GET /api/me/tesla/vehicle-suggestion',
      'GET /api/me/tesla/navigation-capabilities',
      'POST /api/me/tesla/navigation-requests',
    ]);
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
    await expect(
      cancelPlanRunRequest('11111111-1111-4111-8111-111111111111'),
    ).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('keeps a 202 canceling representation instead of treating it as done', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ...p1Fixtures.planRun(runId),
              status: 'canceling',
            }),
            {
              status: 202,
              headers: { 'content-type': 'application/json' },
            },
          ),
      ),
    );
    await expect(cancelPlanRunRequest(runId)).resolves.toMatchObject({
      status: 'canceling',
    });
  });
});
