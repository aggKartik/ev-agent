import { useMutation, useQuery } from '@tanstack/react-query';
import { itinerarySendView } from '#/client/features/plan/helpers/itinerarySend';
import {
  useItinerarySend,
  useItinerarySuccessState,
} from '#/client/features/plan/hooks/useItinerarySendController';
import {
  getTeslaNavigationCapability,
  requestTeslaNavigation,
} from '#/client/lib/api';
import { queryKeys } from '#/client/lib/queryKeys';
import type { PlanResult } from '#/shared/plan/contracts';

export function useSendItineraryToTeslaRest(
  userId: string,
  result: PlanResult | null,
) {
  const success = useItinerarySuccessState();
  const capability = useQuery({
    queryKey: queryKeys.teslaNavigation(userId),
    queryFn: ({ signal }) => getTeslaNavigationCapability(signal),
    staleTime: 60_000,
  });
  const mutation = useMutation({
    retry: false,
    mutationFn: (input: { result: PlanResult }) =>
      requestTeslaNavigation({ result: input.result }),
    onMutate: success.clearSuccess,
    onSuccess: success.noteSuccess,
  });
  const send = useItinerarySend(result, mutation.isPending, (input) => {
    mutation.mutate(input);
  });

  return itinerarySendView({
    send,
    successMessage: success.successMessage,
    pending: mutation.isPending,
    failed: mutation.isError,
    mutationErrorMessage:
      mutation.error instanceof Error
        ? mutation.error.message
        : mutation.error
          ? 'Could not send this itinerary.'
          : null,
    capabilityAvailable: capability.data?.available === true,
    capabilityReason: capability.data?.reason ?? null,
  });
}
