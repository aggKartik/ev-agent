import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import type { SendItineraryToTeslaState } from '#/features/plan/hooks/useSendItineraryToTesla';
import {
  getTeslaNavigationCapability,
  requestTeslaNavigation,
} from '#/lib/api';
import { queryKeys } from '#/lib/queryKeys';
import type { PlanResult } from '#/shared/plan/contracts';

export function useSendItineraryToTeslaRest(
  userId: string,
  result: PlanResult | null,
) {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const capability = useQuery({
    queryKey: queryKeys.teslaNavigation(userId),
    queryFn: ({ signal }) => getTeslaNavigationCapability(signal),
    staleTime: 60_000,
  });
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: { result: PlanResult }) =>
      requestTeslaNavigation({ result: input.result }),
    onMutate: () => {
      setSuccessMessage(null);
    },
    onSuccess: (data) => {
      setSuccessMessage(
        `Sent ${data.stopCount} stops to ${data.vehicleDisplayName ?? 'Tesla'}.`,
      );
    },
  });

  const send = useCallback(() => {
    if (!result || mutation.isPending) return;
    mutation.mutate({ result });
  }, [mutation, result]);

  const state: SendItineraryToTeslaState = mutation.isPending
    ? 'pending'
    : mutation.isError
      ? 'error'
      : successMessage
        ? 'success'
        : 'idle';

  const message =
    (mutation.isError
      ? mutation.error instanceof Error
        ? mutation.error.message
        : 'Could not send this itinerary.'
      : null) ??
    capability.data?.reason ??
    successMessage ??
    'Send this itinerary to your linked Tesla.';

  return {
    send,
    canSend: capability.data?.available === true,
    state,
    message,
    isPending: mutation.isPending,
  };
}
