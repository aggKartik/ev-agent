import { composeOnboardingFleet } from '#/features/onboarding/hooks/composeOnboardingFleet';
import { trpc } from '#/lib/trpc';

/**
 * Tesla + OAuth provider list reads for onboarding CONNECT. No form or stepper;
 * pure tRPC subscription + derived readiness flags.
 */
export type OnboardingFleetContext = ReturnType<
  typeof useOnboardingFleetContext
>;

export function useOnboardingFleetContext(args: {
  selectedTeslaVehicleId: string;
}) {
  const oauthList = trpc.oauth.list.useQuery(undefined, { staleTime: 60_000 });
  const teslaStatus = trpc.oauth.status.useQuery(
    { provider: 'tesla' },
    { staleTime: 0, refetchOnWindowFocus: true },
  );
  const teslaLinked = teslaStatus.data?.linked === true;
  const fleetQuery = trpc.tesla.vehicles.useQuery(undefined, {
    enabled: teslaLinked,
    staleTime: 60_000,
  });

  return composeOnboardingFleet({
    teslaLinked,
    fleetVehicles: fleetQuery.data ?? null,
    fleetFetchSucceeded: fleetQuery.isSuccess,
    fleetLoading: fleetQuery.isLoading,
    selectedTeslaVehicleId: args.selectedTeslaVehicleId,
    providers: oauthList.data,
  });
}
