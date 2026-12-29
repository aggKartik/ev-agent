/** @vitest-environment jsdom */
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { p1Fixtures } from '#/lib/p1Fixtures';
import { jsonResponse, queryWrapper } from '#/test/queryHarness';
import { useDashboardSummaryRest } from './useDashboardSummaryRest';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useDashboardSummaryRest', () => {
  it('builds a linked Tesla summary from REST profile, vehicle, and fleet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/me') return jsonResponse(p1Fixtures.profile);
        if (path === '/api/me/connections/tesla') {
          return jsonResponse(p1Fixtures.connectionLinked);
        }
        if (path === '/api/me/vehicle') return jsonResponse(p1Fixtures.vehicle);
        if (path === '/api/me/tesla/vehicles')
          return jsonResponse(p1Fixtures.fleet);
        return new Response('unexpected', { status: 500 });
      }),
    );

    const { result } = renderHook(() => useDashboardSummaryRest('user_a'), {
      wrapper: queryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.summary.profile.firstName).toBe('Ada');
    });
    expect(result.current.summary).toBeTruthy();
  });
});
