import { clerkMiddleware } from '@clerk/tanstack-react-start/server';
import { afterEach, expect, it, vi } from 'vitest';
import { startInstance } from './start';

vi.mock('@clerk/tanstack-react-start/server', () => ({
  clerkMiddleware: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('restricts production Clerk sessions to the canonical origin', async () => {
  vi.stubEnv('PROD', true);
  await startInstance.getOptions();
  expect(clerkMiddleware).toHaveBeenCalledWith({
    authorizedParties: ['https://ev-agent.com'],
  });
});

it('allows only local Clerk origins in development', async () => {
  vi.stubEnv('PROD', false);
  await startInstance.getOptions();
  expect(clerkMiddleware).toHaveBeenCalledWith({
    authorizedParties: ['http://localhost:3000', 'http://127.0.0.1:3000'],
  });
});
