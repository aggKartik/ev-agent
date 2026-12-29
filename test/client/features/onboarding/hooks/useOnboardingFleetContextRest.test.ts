/** @vitest-environment jsdom */
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOnboardingFleetContextRest } from '#/client/features/onboarding/hooks/useOnboardingFleetContextRest';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { jsonResponse, queryWrapper } from '#test/support/queryHarness';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFleetFetch(fleet: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/oauth/providers') {
        return jsonResponse(p1Fixtures.providers);
      }
      if (path === '/api/me/connections/tesla') {
        return jsonResponse(p1Fixtures.connectionLinked);
      }
      if (path === '/api/me/tesla/vehicles') {
        return jsonResponse(fleet);
      }
      return new Response('unexpected', { status: 500 });
    }),
  );
}

function renderFleet() {
  return renderHook(
    () =>
      useOnboardingFleetContextRest({
        userId: 'user_a',
        selectedTeslaVehicleId: 'car-1',
      }),
    { wrapper: queryWrapper() },
  );
}

describe('useOnboardingFleetContextRest', () => {
  it('marks identity ready when the selected Tesla has catalog year and model', async () => {
    stubFleetFetch(p1Fixtures.fleet);
    const { result } = renderFleet();

    await waitFor(() => {
      expect(result.current.identityReady).toBe(true);
    });
    expect(result.current.teslaConnectedDetail).toContain('2019');
    expect(result.current.resolveProviderLabel('tesla')).toBe('Tesla');
  });

  it('reports an empty fleet slot after a successful linked fetch', async () => {
    stubFleetFetch({
      vehicles: [],
      refreshedAt: p1Fixtures.fleet.refreshedAt,
    });
    const { result } = renderFleet();

    await waitFor(() => {
      expect(result.current.linkedWithoutVehicleSlot).toBe(true);
    });
    expect(result.current.identityReady).toBe(false);
  });
});
