import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { DashboardSummary } from '#/features/dashboard/types/contracts';
import {
  buildDashboardSummary,
  type ComposeTeslaInput,
  composeTeslaSummary,
} from '#/features/dashboard/utils/helpers';
import { getConnection, getMe, getTeslaFleet, getVehicle } from '#/lib/api';
import { invalidateFleet, queryKeys } from '#/lib/queryKeys';
import type { TeslaVehicleClientRow } from '#/shared/tesla/client';
import { pickTeslaVehicleForIdentity } from '#/shared/vehicles/teslaPick';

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

  const summary = useMemo<DashboardSummary>(() => {
    const firstName = profileQuery.data?.firstName ?? null;
    const tesla = composeTeslaSummary({
      teslaStatus: deriveTeslaStatus(teslaStatus, teslaLinked),
      vehiclesQuery: deriveVehiclesQuery(teslaVehicles),
      profileVehicle: vehicleQuery.data?.vehicle ?? null,
      pickVehicle: pickTeslaVehicleForIdentity,
    });
    return buildDashboardSummary({ firstName, tesla });
  }, [
    profileQuery.data?.firstName,
    teslaLinked,
    teslaStatus,
    teslaVehicles,
    vehicleQuery.data?.vehicle,
  ]);

  const refresh = async () => {
    if (!teslaLinked) return;
    const snapshot = await getTeslaFleet({ fresh: true });
    queryClient.setQueryData(queryKeys.fleet(userId), snapshot);
    await invalidateFleet(queryClient, userId);
  };

  return {
    summary,
    isRefreshing: teslaVehicles.isFetching,
    refresh,
  };
}

function deriveTeslaStatus(
  q: {
    data: { linked: boolean } | undefined;
    isPending: boolean;
    isError: boolean;
    error: { message?: string } | null;
  },
  linked: boolean,
): ComposeTeslaInput['teslaStatus'] {
  if (q.isPending) return { kind: 'pending' };
  if (q.isError) {
    return { kind: 'errored', message: q.error?.message ?? '' };
  }
  return linked ? { kind: 'linked' } : { kind: 'unlinked' };
}

function deriveVehiclesQuery(q: {
  data: { vehicles: TeslaVehicleClientRow[] } | undefined;
  isPending: boolean;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: { message?: string } | null;
  dataUpdatedAt: number;
}): ComposeTeslaInput['vehiclesQuery'] {
  const stillLoading =
    q.data === undefined && (q.isPending || q.isLoading || q.isFetching);
  if (stillLoading) return { kind: 'loading' };
  if (q.isError && q.data === undefined) {
    return { kind: 'errored', message: q.error?.message ?? '' };
  }
  const refreshedAt =
    q.dataUpdatedAt > 0
      ? new Date(q.dataUpdatedAt).toISOString()
      : new Date().toISOString();
  return { kind: 'ready', data: q.data?.vehicles ?? [], refreshedAt };
}
