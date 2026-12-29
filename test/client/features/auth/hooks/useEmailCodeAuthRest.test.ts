/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEmailCodeAuthRest } from '#/client/features/auth/hooks/useEmailCodeAuthRest';

const navigate = vi.fn();
const signIn = {
  create: vi.fn(),
  emailCode: {
    sendCode: vi.fn(),
    verifyCode: vi.fn(),
  },
  status: 'complete',
  finalize: vi.fn(),
};
const signUp = {
  create: vi.fn(),
  verifications: {
    sendEmailCode: vi.fn(),
    verifyEmailCode: vi.fn(),
  },
  status: 'complete',
  finalize: vi.fn(),
};

vi.mock('@clerk/react', () => ({
  useSignIn: () => ({ signIn }),
  useSignUp: () => ({ signUp }),
}));

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate }),
}));

afterEach(() => {
  vi.clearAllMocks();
  signIn.status = 'complete';
  signUp.status = 'complete';
});

describe('useEmailCodeAuthRest', () => {
  it('starts sign-in, verifies the code, and finalizes', async () => {
    signIn.create.mockResolvedValue({ error: null });
    signIn.emailCode.sendCode.mockResolvedValue({ error: null });
    signIn.emailCode.verifyCode.mockResolvedValue({ error: null });
    signIn.finalize.mockResolvedValue({ error: null });

    const { result } = renderHook(() => useEmailCodeAuthRest('sign-in'));
    await act(async () => {
      await result.current.start('  ada@example.com  ');
    });
    expect(result.current.stage).toBe('code');
    expect(result.current.email).toBe('ada@example.com');

    await act(async () => {
      await result.current.verify('424242');
    });
    expect(signIn.finalize).toHaveBeenCalledWith();
    expect(navigate).toHaveBeenCalled();
  });

  it('falls back to sign-up when the identifier is unknown', async () => {
    signIn.create.mockResolvedValue({
      error: { message: "Couldn't find your account." },
    });
    signUp.create.mockResolvedValue({ error: null });
    signUp.verifications.sendEmailCode.mockResolvedValue({ error: null });

    const { result } = renderHook(() => useEmailCodeAuthRest('sign-in'));
    await act(async () => {
      await result.current.start('new@example.com');
    });
    expect(signUp.create).toHaveBeenCalled();
    expect(result.current.stage).toBe('code');
  });

  it('validates empty email and code, then resends', async () => {
    signIn.create.mockResolvedValue({ error: null });
    signIn.emailCode.sendCode.mockResolvedValue({ error: null });

    const { result } = renderHook(() => useEmailCodeAuthRest());
    await act(async () => {
      await result.current.start('  ');
    });
    expect(result.current.error).toBe('Enter an email address.');

    await act(async () => {
      await result.current.start('ada@example.com');
    });
    await act(async () => {
      await result.current.verify(' ');
    });
    expect(result.current.error).toBe('Enter the 6-digit code.');

    await act(async () => {
      await result.current.resend();
    });
    expect(signIn.emailCode.sendCode).toHaveBeenCalledTimes(2);

    act(() => {
      result.current.reset();
    });
    expect(result.current.stage).toBe('email');
  });

  it('maps clerk error shapes and incomplete verification', async () => {
    signIn.create.mockResolvedValue({ error: 'plain clerk error' });
    const { result } = renderHook(() => useEmailCodeAuthRest('sign-in'));
    await act(async () => {
      await result.current.start('ada@example.com');
    });
    expect(result.current.error).toBe('plain clerk error');

    signIn.create.mockResolvedValue({ error: null });
    signIn.emailCode.sendCode.mockResolvedValue({ error: null });
    await act(async () => {
      await result.current.start('ada@example.com');
    });
    signIn.status = 'needs_second_factor';
    signIn.emailCode.verifyCode.mockResolvedValue({ error: null });
    await act(async () => {
      await result.current.verify('424242');
    });
    await waitFor(() => {
      expect(result.current.error).toContain('Sign-in not complete');
    });
  });
});
