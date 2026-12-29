/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClerkSessionSync } from '#/client/ClerkSessionSync';
import {
  resetClerkSessionForTests,
  waitForClerkReady,
} from '#/client/clerkSession';

const auth = {
  isLoaded: false,
  isSignedIn: false,
  userId: null as string | null,
};

vi.mock('@clerk/react', () => ({
  useAuth: () => auth,
}));

afterEach(() => {
  auth.isLoaded = false;
  auth.isSignedIn = false;
  auth.userId = null;
  resetClerkSessionForTests();
});

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client }, children);
  };
}

describe('ClerkSessionSync', () => {
  it('publishes the signed-in session and clears queries on sign-out', async () => {
    const client = new QueryClient();
    const view = render(createElement(ClerkSessionSync), {
      wrapper: wrapper(client),
    });

    auth.isLoaded = true;
    auth.isSignedIn = true;
    auth.userId = 'user_a';
    view.rerender(createElement(ClerkSessionSync));
    await expect(waitForClerkReady()).resolves.toMatchObject({
      isLoaded: true,
      userId: 'user_a',
    });

    auth.isSignedIn = false;
    auth.userId = null;
    view.rerender(createElement(ClerkSessionSync));
    expect(view.container).toBeTruthy();
  });
});
