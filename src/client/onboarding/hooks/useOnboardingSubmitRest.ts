import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { patchMe, putVehicleSelection } from '#/client/lib/api';
import { invalidateOnboarding } from '#/client/lib/queryKeys';
import { clearPersisted } from '#/client/onboarding/helpers/onboarding-storage';
import { runOnboardingSubmit } from '#/client/onboarding/helpers/onboardingSubmitRun';

export function useOnboardingSubmitRest(userId: string) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = useCallback(
    async (firstNameRaw: string, formValues: { teslaVehicleId: string }) => {
      try {
        await runOnboardingSubmit({
          firstNameRaw,
          teslaVehicleId: formValues.teslaVehicleId,
          setSubmitError,
          write: async (firstName, teslaVehicleId) => {
            setIsSubmitting(true);
            await patchMe(firstName);
            await putVehicleSelection(teslaVehicleId);
          },
          finish: async () => {
            clearPersisted();
            await invalidateOnboarding(queryClient, userId);
            void navigate({ to: '/dashboard' });
          },
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [navigate, queryClient, userId],
  );

  return { submit, isSubmitting, error: submitError };
}
