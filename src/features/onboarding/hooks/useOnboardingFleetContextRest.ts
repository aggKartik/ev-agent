import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { onboardingVehicleSummary } from '#/features/onboarding/utils/vehicleSummary';
import { getConnection, getTeslaFleet, listOAuthProviders } from '#/lib/api';
import { queryKeys } from '#/lib/queryKeys';
import type { TeslaVehicleClientRow } from '#/shared/tesla/client';

function isCatalogIdentityReady(args: {
  model: string | null;
  year: string | null;
}): boolean {
  const model = args.model?.trim();
  const year = args.year;
  return (
    typeof model === 'string' &&
    model.length > 0 &&
    typeof year === 'string' &&
    /^\d{4}$/.test(year)
  );
}

export function useOnboardingFleetContextRest(args: {
  userId: string;
  selectedTeslaVehicleId: string;
}) {
  const { userId, selectedTeslaVehicleId } = args;

  const oauthList = useQuery({
    queryKey: queryKeys.providers(),
    queryFn: ({ signal }) => listOAuthProviders(signal),
    staleTime: 60_000,
  });

  const teslaStatus = useQuery({
    queryKey: queryKeys.connections(userId, 'tesla'),
    queryFn: ({ signal }) => getConnection('tesla', signal),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const teslaLinked = teslaStatus.data?.linked === true;

  const fleetQuery = useQuery({
    queryKey: queryKeys.fleet(userId),
    queryFn: ({ signal }) => getTeslaFleet({ signal }),
    enabled: teslaLinked,
    staleTime: 60_000,
  });

  const fleetVehicles: TeslaVehicleClientRow[] | null =
    fleetQuery.data?.vehicles ?? null;
  const fleetFetchSucceeded = fleetQuery.isSuccess;

  const selectedRow = useMemo(() => {
    if (!fleetVehicles || !selectedTeslaVehicleId.trim()) return null;
    return (
      fleetVehicles.find((v) => v.id === selectedTeslaVehicleId.trim()) ?? null
    );
  }, [fleetVehicles, selectedTeslaVehicleId]);

  const selectedPrefill = selectedRow?.onboardingIdentity ?? null;
  const prefillSuccess = teslaLinked && fleetFetchSucceeded;
  const catalogIdentityReady = isCatalogIdentityReady({
    model: selectedPrefill?.model ?? null,
    year: selectedPrefill?.year ?? null,
  });

  const identityReady =
    prefillSuccess && selectedRow != null && catalogIdentityReady;

  const linkedButNoVinIdentity =
    prefillSuccess &&
    (fleetVehicles?.length ?? 0) > 0 &&
    selectedRow != null &&
    !catalogIdentityReady;

  const linkedWithoutVehicleSlot =
    prefillSuccess && fleetVehicles?.length === 0;

  const resolveProviderLabel = useCallback(
    (slug: string) =>
      oauthList.data?.find((p) => p.slug === slug)?.label ??
      slug.charAt(0).toUpperCase() + slug.slice(1),
    [oauthList.data],
  );

  const trimmedTeslaSummary = useMemo(
    () => onboardingVehicleSummary(selectedPrefill).trim(),
    [selectedPrefill],
  );

  const teslaConnectedDetail = useMemo(() => {
    if (trimmedTeslaSummary.length > 0) return trimmedTeslaSummary;
    if (teslaLinked) return 'Live data ready';
    return null;
  }, [trimmedTeslaSummary, teslaLinked]);

  return {
    teslaLinked,
    identityReady,
    linkedButNoVinIdentity,
    linkedWithoutVehicleSlot,
    trimmedTeslaSummary,
    teslaConnectedDetail,
    resolveProviderLabel,
    fleetVehicles,
    fleetLoading: fleetQuery.isLoading,
    fleetFetchSucceeded,
    providers: oauthList.data ?? [],
  };
}
