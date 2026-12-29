/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDashboardSummaryRest } from '#/client/features/dashboard/hooks/useDashboardSummaryRest';
import { queryKeys } from '#/client/lib/queryKeys';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { jsonResponse, queryWrapper } from '#test/support/queryHarness';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubDashboardFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/me') return jsonResponse(p1Fixtures.profile);
      if (path === '/api/me/connections/tesla') {
        return jsonResponse(p1Fixtures.connectionLinked);
      }
      if (path === '/api/me/vehicle') return jsonResponse(p1Fixtures.vehicle);
      if (path.startsWith('/api/me/tesla/vehicles')) {
        return jsonResponse(p1Fixtures.fleet);
      }
      return new Response('unexpected', { status: 500 });
    }),
  );
}

describe('useDashboardSummaryRest', () => {
  it('builds a linked Tesla summary from REST profile, vehicle, and fleet', async () => {
    stubDashboardFetch();

    const { result } = renderHook(() => useDashboardSummaryRest('user_a'), {
      wrapper: queryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.summary.profile.firstName).toBe('Ada');
    });
    expect(result.current.summary).toBeTruthy();
  });

  it('invalidates planning context after a forced Tesla refresh', async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    client.setQueryData(queryKeys.planningContext('user_a'), {
      liveBatteryPercent: 25,
    });
    stubDashboardFetch();

    const { result } = renderHook(() => useDashboardSummaryRest('user_a'), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children),
    });
    await waitFor(() => {
      expect(result.current.summary.profile.firstName).toBe('Ada');
    });
    await result.current.refresh();
    expect(
      client.getQueryState(queryKeys.planningContext('user_a'))?.isInvalidated,
    ).toBe(true);
  });
});
