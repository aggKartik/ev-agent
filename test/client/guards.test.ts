import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetClerkSessionForTests } from '#/client/clerkSession';
import {
  isForceOnboarding,
  loadCachedMe,
  resolveOnboardedGate,
  resolveOnboardingGate,
  resolveSignedInGate,
} from '#/client/guards';
import { p1Fixtures } from '#test/support/p1Fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
  resetClerkSessionForTests();
});

function redirectTarget(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidate = error as { to?: string; options?: { to?: string } };
  return candidate.to ?? candidate.options?.to;
}

describe('candidate route guards', () => {
  it('sends signed-out visitors to sign-in', () => {
    try {
      resolveSignedInGate({
        isLoaded: true,
        isSignedIn: false,
        userId: null,
      });
      throw new Error('expected redirect');
    } catch (error) {
      expect(redirectTarget(error)).toBe('/sign-in');
    }
  });

  it('sends drivers without a vehicle to onboarding', () => {
    try {
      resolveOnboardedGate({
        lookup: { ok: true, profile: p1Fixtures.profileNew },
        destination: 'dashboard',
      });
      throw new Error('expected redirect');
    } catch (error) {
      expect(redirectTarget(error)).toBe('/onboarding');
    }
  });

  it('lets onboarded drivers stay unless force is set', () => {
    try {
      resolveOnboardingGate({
        lookup: { ok: true, profile: p1Fixtures.profile },
        force: undefined,
      });
      throw new Error('expected redirect');
    } catch (error) {
      expect(redirectTarget(error)).toBe('/dashboard');
    }

    expect(() =>
      resolveOnboardingGate({
        lookup: { ok: true, profile: p1Fixtures.profile },
        force: '1',
      }),
    ).not.toThrow();
    expect(isForceOnboarding(true)).toBe(true);
    expect(isForceOnboarding('true')).toBe(true);
    expect(isForceOnboarding(1)).toBe(true);
  });

  it('does not bounce between routes when /me lookup fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    );
    const lookup = await loadCachedMe(new QueryClient(), 'user_a');
    expect(lookup).toEqual({ ok: false, unauthorized: false });
    expect(() =>
      resolveOnboardedGate({ lookup, destination: 'plan' }),
    ).not.toThrow();
    expect(() =>
      resolveOnboardingGate({ lookup, force: undefined }),
    ).not.toThrow();
  });

  it('treats a 401 /me lookup as signed out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify(p1Fixtures.problem), {
            status: 401,
            headers: { 'content-type': 'application/problem+json' },
          }),
      ),
    );
    const lookup = await loadCachedMe(new QueryClient(), 'user_a');
    expect(lookup.ok).toBe(false);
    try {
      resolveOnboardedGate({ lookup, destination: 'dashboard' });
      throw new Error('expected redirect');
    } catch (error) {
      expect(redirectTarget(error)).toBe('/sign-in');
    }
  });
});
