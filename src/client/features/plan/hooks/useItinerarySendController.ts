import { useCallback, useState } from 'react';
import { itinerarySentMessage } from '#/client/features/plan/helpers/itinerarySend';
import type { PlanResult } from '#/shared/plan/contracts';

export function useItinerarySuccessState() {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const clearSuccess = useCallback(() => {
    setSuccessMessage(null);
  }, []);
  const noteSuccess = useCallback(
    (data: { stopCount: number; vehicleDisplayName: string | null }) => {
      setSuccessMessage(itinerarySentMessage(data));
    },
    [],
  );
  return { successMessage, clearSuccess, noteSuccess };
}

export function useItinerarySend(
  result: PlanResult | null,
  pending: boolean,
  mutate: (input: { result: PlanResult }) => void,
) {
  return useCallback(() => {
    if (!result || pending) return;
    mutate({ result });
  }, [mutate, pending, result]);
}
