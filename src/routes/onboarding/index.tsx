import { createFileRoute } from '@tanstack/react-router';
import Header from '#/components/layout/Header';
import ConnectStepStart from '#/features/onboarding/components/ConnectStepStart';
import OnboardingProfileGate from '#/features/onboarding/components/OnboardingProfileGate';
import { useOnboardingFleetContext } from '#/features/onboarding/hooks/useOnboardingFleetContext';
import { useOnboardingInitialState } from '#/features/onboarding/hooks/useOnboardingInitialState';
import { useOnboardingSubmit } from '#/features/onboarding/hooks/useOnboardingSubmit';
import { parseOnboardingSearch } from '#/features/onboarding/utils/search';
import { trpc } from '#/lib/trpc';

export const Route = createFileRoute('/onboarding/')({
  validateSearch: parseOnboardingSearch,
  component: OnboardingRoute,
});

function useStartFleet(selectedTeslaVehicleId: string) {
  return useOnboardingFleetContext({ selectedTeslaVehicleId });
}

function OnboardingRoute() {
  const search = Route.useSearch();
  const initial = useOnboardingInitialState();
  const profileQuery = trpc.user.profile.useQuery(undefined, {
    staleTime: 5 * 60_000,
  });

  return (
    <OnboardingProfileGate
      fetched={profileQuery.isFetched}
      firstName={profileQuery.data?.firstName}
      initial={initial}
      search={search}
      header={(sessionLabel) => (
        <Header sessionLabel={sessionLabel} buildLabel="v1.0 BETA" showMeta />
      )}
      useFleet={useStartFleet}
      useSubmit={useOnboardingSubmit}
      ConnectStepComponent={ConnectStepStart}
    />
  );
}
