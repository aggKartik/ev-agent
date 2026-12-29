/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGoogleOAuthRest } from '#/client/features/auth/hooks/useGoogleOAuthRest';

const signIn = { sso: vi.fn() };
const signUp = { sso: vi.fn() };

vi.mock('@clerk/react', () => ({
  useSignIn: () => ({ signIn }),
  useSignUp: () => ({ signUp }),
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('useGoogleOAuthRest', () => {
  it('starts Google sign-in and surfaces SSO or thrown errors', async () => {
    signIn.sso.mockResolvedValueOnce({ error: null });
    const { result } = renderHook(() => useGoogleOAuthRest('sign-in'));
    expect(result.current.ready).toBe(true);

    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBeNull();

    signIn.sso.mockResolvedValueOnce({ error: {} });
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBe('Unable to start Google sign-in.');

    signIn.sso.mockRejectedValueOnce(new Error('popup closed'));
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBe('popup closed');

    signIn.sso.mockRejectedValueOnce('boom');
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBe('Unexpected error.');
  });

  it('uses the sign-up resource and fallback copy', async () => {
    signUp.sso.mockResolvedValueOnce({ error: { message: 'denied' } });
    const { result } = renderHook(() => useGoogleOAuthRest('sign-up'));
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBe('denied');
  });
});
