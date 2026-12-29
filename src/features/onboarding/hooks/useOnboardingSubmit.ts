import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { runOnboardingSubmit } from '#/features/onboarding/hooks/onboardingSubmitRun';
import { clearPersisted } from '#/features/onboarding/utils/onboarding-storage';
import { trpc } from '#/lib/trpc';

/**
 * Applies Clerk first name then persists the **Driver**-picked Tesla Fleet
 * vehicle (`teslaVehicleId`) on the server. Clears onboarding sessionStorage;
 * routes to `/dashboard`.
 */
export function useOnboardingSubmit() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const setFirstName = trpc.user.setFirstName.useMutation();
  const completeTeslaOnboarding =
    trpc.vehicle.completeOnboardingFromTesla.useMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const submit = useCallback(
    async (firstNameRaw: string, formValues: { teslaVehicleId: string }) => {
      await runOnboardingSubmit({
        firstNameRaw,
        teslaVehicleId: formValues.teslaVehicleId,
        setSubmitError,
        write: async (firstName, teslaVehicleId) => {
          await setFirstName.mutateAsync({ firstName });
          await completeTeslaOnboarding.mutateAsync({ teslaVehicleId });
        },
        finish: async () => {
          clearPersisted();
          await utils.user.profile.invalidate();
          await utils.vehicle.get.invalidate();
          await utils.tesla.vehicles.invalidate();
          void navigate({ to: '/dashboard' });
        },
      });
    },
    [
      navigate,
      setFirstName,
      completeTeslaOnboarding,
      utils.user.profile,
      utils.vehicle.get,
      utils.tesla.vehicles,
    ],
  );

  return {
    submit,
    isSubmitting: setFirstName.isPending || completeTeslaOnboarding.isPending,
    error: submitError,
  };
}
