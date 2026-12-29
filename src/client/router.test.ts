import { describe, expect, it } from 'vitest';
import { createCandidateQueryClient } from './queryClient';
import { createCandidateRouter } from './router';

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
});
