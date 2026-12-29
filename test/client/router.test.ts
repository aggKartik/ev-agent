import { describe, expect, it } from 'vitest';
import { createCandidateQueryClient } from '#/client/queryClient';
import { createCandidateRouter } from '#/client/router';

describe('candidate client router', () => {
  it('registers the UI routes only', () => {
    const router = createCandidateRouter(createCandidateQueryClient());
    const paths = router.routesByPath
      ? Object.keys(router.routesByPath).sort()
      : [];
    expect(paths).toEqual([
      '/',
      '/dashboard',
      '/onboarding',
      '/plan',
      '/sign-in',
      '/sign-up',
      '/sso-callback',
    ]);
  });

  it('disables automatic mutation retries', () => {
    const client = createCandidateQueryClient();
    expect(client.getDefaultOptions().mutations?.retry).toBe(false);
  });

  it('keeps a pending shell during route loads', () => {
    const router = createCandidateRouter(createCandidateQueryClient());
    expect(router.options.defaultPendingComponent).toBeTypeOf('function');
    expect(router.options.defaultPendingMs).toBe(0);
    expect(router.routesById.__root__.options.pendingComponent).toBeTypeOf(
      'function',
    );
  });
});
