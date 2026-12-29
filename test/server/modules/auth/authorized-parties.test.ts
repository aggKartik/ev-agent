import { describe, expect, it, vi } from 'vitest';

describe('authorizedParties', () => {
  it('allows local Start and Vite origins outside production', async () => {
    vi.resetModules();
    vi.doMock('#/server/common/config/env', () => ({
      env: { NODE_ENV: 'development' },
    }));
    const { authorizedParties } = await import(
      '#/server/modules/auth/helpers/authorized-parties'
    );
    expect(authorizedParties).toEqual([
      'http://localhost:3000', // pragma: allowlist secret
      'http://127.0.0.1:3000',
    ]);
  });

  it('keeps production Clerk parties on the canonical origin', async () => {
    vi.resetModules();
    vi.doMock('#/server/common/config/env', () => ({
      env: { NODE_ENV: 'production' },
    }));
    const { authorizedParties } = await import(
      '#/server/modules/auth/helpers/authorized-parties'
    );
    expect(authorizedParties).toEqual(['https://ev-agent.com']);
    expect(authorizedParties).not.toContain('http://127.0.0.1:3000');
    expect(authorizedParties).not.toContain('http://localhost:3000'); // pragma: allowlist secret
  });
});
