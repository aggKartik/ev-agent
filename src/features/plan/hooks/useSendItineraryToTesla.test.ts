/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { p1Fixtures } from '#/lib/p1Fixtures';
import { useSendItineraryToTesla } from './useSendItineraryToTesla';

const capabilityQuery = vi.hoisted(() => vi.fn());
const mutationState = vi.hoisted(() => ({
  isPending: false,
  isError: false,
  error: null as { message: string } | null,
  mutate: vi.fn(),
  onSuccess: undefined as
    | ((data: { stopCount: number; vehicleDisplayName: string | null }) => void)
    | undefined,
}));

vi.mock('#/lib/trpc', () => ({
  trpc: {
    tesla: {
      sendItineraryCapability: {
        useQuery: capabilityQuery,
      },
      sendItinerary: {
        useMutation: (opts: {
          onMutate?: () => void;
          onSuccess?: (data: {
            stopCount: number;
            vehicleDisplayName: string | null;
          }) => void;
        }) => {
          mutationState.onSuccess = opts.onSuccess;
          return {
            isPending: mutationState.isPending,
            isError: mutationState.isError,
            error: mutationState.error,
            mutate: (input: unknown) => {
              opts.onMutate?.();
              mutationState.mutate(input);
            },
          };
        },
      },
    },
  },
}));

afterEach(() => {
  mutationState.isPending = false;
  mutationState.isError = false;
  mutationState.error = null;
  mutationState.mutate.mockReset();
  capabilityQuery.mockReset();
});

describe('useSendItineraryToTesla', () => {
  it('enables send when navigation is available and reports success', () => {
    capabilityQuery.mockReturnValue({
      data: p1Fixtures.navigationCapability,
    });
    const { result, rerender } = renderHook(() =>
      useSendItineraryToTesla(p1Fixtures.planResult),
    );
    expect(result.current.canSend).toBe(true);

    act(() => {
      result.current.send();
    });
    expect(mutationState.mutate).toHaveBeenCalled();

    act(() => {
      mutationState.onSuccess?.({
        stopCount: 2,
        vehicleDisplayName: 'Blue 3',
      });
    });
    rerender();
    expect(result.current.state).toBe('success');
    expect(result.current.message).toContain('Blue 3');
  });
});
