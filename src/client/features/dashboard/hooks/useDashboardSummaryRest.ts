import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { composeDashboardSummary } from '#/client/features/dashboard/helpers/composeDashboardSummary';
import type { DashboardSummary } from '#/client/features/dashboard/types/contracts';
import {
  getConnection,
  getMe,
  getTeslaFleet,
  getVehicle,
} from '#/client/lib/api';
import {
  invalidateFleet,
  invalidatePlanContext,
  queryKeys,
} from '#/client/lib/queryKeys';

export function useDashboardSummaryRest(userId: string): {
  summary: DashboardSummary;
  isRefreshing: boolean;
  refresh: () => Promise<void>;
} {
  const queryClient = useQueryClient();
  const profileQuery = useQuery({
    queryKey: queryKeys.me(userId),
    queryFn: ({ signal }) => getMe(signal),
    staleTime: 5 * 60_000,
  });
  const teslaStatus = useQuery({
    queryKey: queryKeys.connections(userId, 'tesla'),
    queryFn: ({ signal }) => getConnection('tesla', signal),
    staleTime: 60_000,
  });
  const vehicleQuery = useQuery({
    queryKey: queryKeys.vehicle(userId),
    queryFn: ({ signal }) => getVehicle(signal),
    staleTime: 5 * 60_000,
  });
  const teslaLinked = teslaStatus.data?.linked === true;
  const teslaVehicles = useQuery({
    queryKey: queryKeys.fleet(userId),
    queryFn: ({ signal }) => getTeslaFleet({ signal }),
    enabled: teslaLinked,
    staleTime: 60_000,
  });

  const summary = useMemo(
    () =>
      composeDashboardSummary({
        firstName: profileQuery.data?.firstName ?? null,
        teslaStatus,
        teslaLinked,
        vehicles: {
          data: teslaVehicles.data?.vehicles,
          isPending: teslaVehicles.isPending,
          isLoading: teslaVehicles.isLoading,
          isFetching: teslaVehicles.isFetching,
          isError: teslaVehicles.isError,
          error: teslaVehicles.error,
          dataUpdatedAt: teslaVehicles.dataUpdatedAt,
        },
        profileVehicle: vehicleQuery.data?.vehicle ?? null,
      }),
    [
      profileQuery.data?.firstName,
      teslaLinked,
      teslaStatus,
      teslaVehicles,
      vehicleQuery.data?.vehicle,
    ],
  );

  const refresh = async () => {
    if (!teslaLinked) return;
    const snapshot = await getTeslaFleet({ fresh: true });
    queryClient.setQueryData(queryKeys.fleet(userId), snapshot);
    await invalidateFleet(queryClient, userId);
    await invalidatePlanContext(queryClient, userId);
  };

  return {
    summary,
    isRefreshing: teslaVehicles.isFetching,
    refresh,
  };
}
