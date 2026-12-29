/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSendItineraryToTeslaRest } from '#/client/features/plan/hooks/useSendItineraryToTeslaRest';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { jsonResponse, queryWrapper } from '#test/support/queryHarness';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useSendItineraryToTeslaRest', () => {
  it('enables send when navigation is available and reports success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === '/api/me/tesla/navigation-capabilities') {
          return jsonResponse(p1Fixtures.navigationCapability);
        }
        if (
          path === '/api/me/tesla/navigation-requests' &&
          init?.method === 'POST'
        ) {
          return jsonResponse({
            sent: true,
            vehicleDisplayName: 'Blue 3',
            vinSuffix: '0001',
            stopCount: 2,
            command: 'navigation_waypoints_request',
          });
        }
        return new Response('unexpected', { status: 500 });
      }),
    );

    const { result } = renderHook(
      () => useSendItineraryToTeslaRest('user_a', p1Fixtures.planResult),
      { wrapper: queryWrapper() },
    );

    await waitFor(() => {
      expect(result.current.canSend).toBe(true);
    });

    act(() => {
      result.current.send();
    });

    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(result.current.message).toContain('Blue 3');
  });
});
