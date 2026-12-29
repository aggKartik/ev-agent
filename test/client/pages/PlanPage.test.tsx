/** @vitest-environment jsdom */
import { render, screen, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlanFlowStore } from '#/client/features/plan/store';
import { PlanPage } from '#/client/pages/PlanPage';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { jsonResponse, queryWrapper } from '#test/support/queryHarness';
import { makePlanResult } from '#test/support/testFactories';

vi.mock('@clerk/react', () => {
  const signOut = vi.fn();
  return {
    useClerk: () => ({ signOut }),
    Show: () => null,
    useAuth: () => ({ userId: 'user_a', isSignedIn: true }),
  };
});

vi.mock('@tanstack/react-router', () => ({
  Link({ children, to }: { children: ReactNode; to: string }) {
    return createElement('span', { 'data-to': to }, children);
  },
}));

vi.mock('#/client/features/plan/components/PlanStage', () => ({
  default: () => createElement('div', null, 'Plan stage'),
}));

vi.mock('#/client/features/plan/components/ItineraryStage', () => ({
  default: () => createElement('div', null, 'Itinerary stage'),
}));

vi.mock('#/client/features/plan/components/ReadyPlanForm', () => ({
  default: () => createElement('div', null, 'Plan stage'),
}));

beforeEach(() => {
  usePlanFlowStore.getState().editPlan();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PlanPage', () => {
  it('loads planning context and then shows the ready itinerary', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/planning-context') {
          return jsonResponse({
            ...p1Fixtures.planningContext,
            vehicleProfile: p1Fixtures.vehicle.profile,
          });
        }
        return jsonResponse({}, 500);
      }),
    );

    render(createElement(PlanPage), { wrapper: queryWrapper() });
    expect(screen.getByText('Loading your vehicle profile…')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText('Plan stage')).toBeTruthy();
    });
    expect(screen.getByText('TRIP · NEW')).toBeTruthy();

    usePlanFlowStore.getState().applyResult(makePlanResult());
    await waitFor(() => {
      expect(screen.getByText('Itinerary stage')).toBeTruthy();
    });
    expect(screen.getByText('TRIP · READY')).toBeTruthy();
  });
});
