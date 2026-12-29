import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { clearPersisted } from '#/features/onboarding/utils/onboarding-storage';
import { patchMe, putVehicleSelection } from '#/lib/api';
import { invalidateOnboarding } from '#/lib/queryKeys';

export function useOnboardingSubmitRest(userId: string) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = useCallback(
    async (firstNameRaw: string, formValues: { teslaVehicleId: string }) => {
      setSubmitError(null);
      try {
        const firstName = firstNameRaw.trim();
        if (!firstName) return;

        const tid = formValues.teslaVehicleId.trim();
        if (!tid) {
          setSubmitError('Pick a Tesla vehicle to continue.');
          return;
        }

        setIsSubmitting(true);
        await patchMe(firstName);
        await putVehicleSelection(tid);
        clearPersisted();
        await invalidateOnboarding(queryClient, userId);
        void navigate({ to: '/dashboard' });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not finish setup. Try again.';
        setSubmitError(message);
      } finally {
        setIsSubmitting(false);
      }
    },
    [navigate, queryClient, userId],
  );

  return { submit, isSubmitting, error: submitError };
}
