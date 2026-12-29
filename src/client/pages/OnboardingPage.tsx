import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import OnboardingProfileGate from '#/features/onboarding/components/OnboardingProfileGate';
import { useOnboardingFleetContextRest } from '#/features/onboarding/hooks/useOnboardingFleetContextRest';
import { useOnboardingInitialState } from '#/features/onboarding/hooks/useOnboardingInitialState';
import { useOnboardingSubmitRest } from '#/features/onboarding/hooks/useOnboardingSubmitRest';
import { parseOnboardingSearch } from '#/features/onboarding/utils/search';
import { getMe } from '#/lib/api';
import { queryKeys } from '#/lib/queryKeys';
import CandidateHeader from '../CandidateHeader';

function useCandidateFleet(selectedTeslaVehicleId: string) {
  const { userId } = useAuth();
  return useOnboardingFleetContextRest({
    userId: userId ?? 'anonymous',
    selectedTeslaVehicleId,
  });
}

function useCandidateSubmit() {
  const { userId } = useAuth();
  return useOnboardingSubmitRest(userId ?? 'anonymous');
}

export function OnboardingPage() {
  const search = parseOnboardingSearch(
    useSearch({ strict: false }) as Record<string, unknown>,
  );
  const { userId } = useAuth();
  const initial = useOnboardingInitialState();
  const resolvedUserId = userId ?? 'anonymous';
  const profileQuery = useQuery({
    queryKey: queryKeys.me(resolvedUserId),
    queryFn: ({ signal }) => getMe(signal),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
  });

  return (
    <OnboardingProfileGate
      fetched={profileQuery.isFetched}
      firstName={profileQuery.data?.firstName}
      initial={initial}
      search={search}
      header={(sessionLabel) => (
        <CandidateHeader
          sessionLabel={sessionLabel}
          buildLabel="v1.0 BETA"
          showMeta
        />
      )}
      useFleet={useCandidateFleet}
      useSubmit={useCandidateSubmit}
    />
  );
}
