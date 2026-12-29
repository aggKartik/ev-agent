import { itinerarySendView } from '#/features/plan/hooks/itinerarySend';
import {
  useItinerarySend,
  useItinerarySuccessState,
} from '#/features/plan/hooks/useItinerarySendController';
import { trpc } from '#/lib/trpc';
import type { PlanResult } from '#/shared/plan/contracts';

export type SendItineraryToTeslaState =
  | 'idle'
  | 'pending'
  | 'success'
  | 'error';

export function useSendItineraryToTesla(result: PlanResult | null) {
  const { successMessage, clearSuccess, noteSuccess } =
    useItinerarySuccessState();
  const capability = trpc.tesla.sendItineraryCapability.useQuery(undefined, {
    staleTime: 60_000,
  });
  const mutation = trpc.tesla.sendItinerary.useMutation({
    onMutate: clearSuccess,
    onSuccess: noteSuccess,
  });
  const send = useItinerarySend(result, mutation.isPending, mutation.mutate);

  return itinerarySendView({
    pending: mutation.isPending,
    failed: mutation.isError,
    mutationErrorMessage: mutation.isError
      ? (mutation.error?.message ?? null)
      : null,
    capabilityAvailable: capability.data?.available === true,
    capabilityReason: capability.data?.reason ?? null,
    successMessage,
    send,
  });
}
