import type { ComposeTeslaInput } from '#/client/features/dashboard/helpers/helpers';
import type { TeslaVehicleClientRow } from '#/shared/tesla/client';

type StatusQuery = {
  data: { linked: boolean } | undefined;
  isPending: boolean;
  isError: boolean;
  error: { message?: string } | null;
};

type VehiclesQuery = {
  data: TeslaVehicleClientRow[] | undefined;
  isPending: boolean;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: { message?: string } | null;
  dataUpdatedAt: number;
};

export function deriveTeslaStatus(
  q: StatusQuery,
  linked: boolean,
): ComposeTeslaInput['teslaStatus'] {
  if (q.isPending) return { kind: 'pending' };
  if (q.isError) {
    return { kind: 'errored', message: q.error?.message ?? '' };
  }
  return linked ? { kind: 'linked' } : { kind: 'unlinked' };
}

export function deriveVehiclesQuery(
  q: VehiclesQuery,
): ComposeTeslaInput['vehiclesQuery'] {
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
  return { kind: 'ready', data: q.data ?? [], refreshedAt };
}
