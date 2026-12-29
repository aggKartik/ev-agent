/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOnboardingSubmitRest } from '#/client/features/onboarding/hooks/useOnboardingSubmitRest';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { jsonResponse, queryWrapper } from '#test/support/queryHarness';

const navigate = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  navigate.mockReset();
});

function renderSubmit() {
  return renderHook(() => useOnboardingSubmitRest('user_a'), {
    wrapper: queryWrapper(),
  });
}

async function submitAda(result: {
  current: ReturnType<typeof useOnboardingSubmitRest>;
}) {
  await act(async () => {
    await result.current.submit('Ada', { teslaVehicleId: 'car-1' });
  });
}

describe('useOnboardingSubmitRest', () => {
  it('requires a name and a Tesla vehicle before writing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderSubmit();

    await act(async () => {
      await result.current.submit('   ', { teslaVehicleId: 'car-1' });
    });
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.submit('Ada', { teslaVehicleId: '  ' });
    });
    expect(result.current.error).toBe('Pick a Tesla vehicle to continue.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('saves the profile and selection, then navigates', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === '/api/me' && init?.method === 'PATCH') {
          return jsonResponse(p1Fixtures.profile);
        }
        if (path === '/api/me/vehicle-selection' && init?.method === 'PUT') {
          return jsonResponse(p1Fixtures.vehicle);
        }
        return new Response('unexpected', { status: 500 });
      }),
    );

    const { result } = renderSubmit();
    await submitAda(result);

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ to: '/dashboard' });
    });
    expect(result.current.error).toBeNull();
    expect(result.current.isSubmitting).toBe(false);
  });

  it('surfaces a submit failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    );
    const { result } = renderSubmit();
    await submitAda(result);
    expect(result.current.error).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });
});
