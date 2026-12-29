import { useQuery } from '@tanstack/react-query';
import { composeOnboardingFleet } from '#/client/features/onboarding/helpers/composeOnboardingFleet';
import {
  getConnection,
  getTeslaFleet,
  listOAuthProviders,
} from '#/client/lib/api';
import { queryKeys } from '#/client/lib/queryKeys';
import type { TeslaVehicleClientRow } from '#/shared/tesla/client';

export function useOnboardingFleetContextRest(args: {
  userId: string;
  selectedTeslaVehicleId: string;
}) {
  const oauthList = useQuery({
    queryKey: queryKeys.providers(),
    queryFn: ({ signal }) => listOAuthProviders(signal),
    staleTime: 60_000,
  });
  const teslaStatus = useQuery({
    queryKey: queryKeys.connections(args.userId, 'tesla'),
    queryFn: ({ signal }) => getConnection('tesla', signal),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const teslaLinked = teslaStatus.data?.linked === true;
  const fleetQuery = useQuery({
    queryKey: queryKeys.fleet(args.userId),
    queryFn: ({ signal }) => getTeslaFleet({ signal }),
    enabled: teslaLinked,
    staleTime: 60_000,
  });
  const fleetVehicles: TeslaVehicleClientRow[] | null =
    fleetQuery.data?.vehicles ?? null;

  return {
    ...composeOnboardingFleet({
      teslaLinked,
      fleetVehicles,
      fleetFetchSucceeded: fleetQuery.isSuccess,
      fleetLoading: fleetQuery.isLoading,
      selectedTeslaVehicleId: args.selectedTeslaVehicleId,
      providers: oauthList.data,
    }),
    providers: oauthList.data ?? [],
  };
}
