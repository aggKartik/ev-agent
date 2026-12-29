/** @vitest-environment jsdom */
import { render, screen, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnboardingPage } from '#/client/onboarding/OnboardingPage';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { jsonResponse, queryWrapper } from '#test/support/queryHarness';

vi.mock('@clerk/react', () => ({
  Show: () => null,
  useAuth() {
    return { isLoaded: true, userId: 'user_a' };
  },
  useClerk() {
    return {
      signOut: vi.fn(async () => undefined),
    };
  },
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: { children: ReactNode; to: string }) =>
    createElement('a', { ...props, href: to }, children),
  useNavigate: () => vi.fn(),
  useSearch: () => ({}),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OnboardingPage', () => {
  it('waits for the profile, then opens the name step', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/me') return jsonResponse(p1Fixtures.profileNew);
        if (path === '/api/oauth/providers')
          return jsonResponse(p1Fixtures.providers);
        if (path === '/api/me/connections/tesla') {
          return jsonResponse(p1Fixtures.connectionUnlinked);
        }
        return jsonResponse({}, 500);
      }),
    );

    render(createElement(OnboardingPage), { wrapper: queryWrapper() });
    expect(screen.getByText('Loading your profile…')).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText('Loading your profile…')).toBeNull();
    });
    expect(screen.getByText('SESSION · 01/03')).toBeTruthy();
  });
});
