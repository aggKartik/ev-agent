import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  type CurrentLocation,
  currentLocationView,
  locationSource,
  locationStillPending,
  toTeslaCoordinate,
} from '#/client/features/plan/helpers/currentLocation';
import { useDeviceCoordinate } from '#/client/features/plan/hooks/currentLocation';
import { getTeslaLocation, lookupAddress } from '#/client/lib/api';
import { queryKeys } from '#/client/lib/queryKeys';

export function useCurrentLocationRest(userId: string): CurrentLocation {
  const teslaCurrent = useQuery({
    queryKey: queryKeys.teslaLocation(userId),
    queryFn: ({ signal }) => getTeslaLocation(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const teslaCoord = toTeslaCoordinate(teslaCurrent.data);
  const device = useDeviceCoordinate({
    teslaLoading: teslaCurrent.isLoading,
    teslaCoord,
  });
  const coord = teslaCoord ?? device.coord;
  const reverse = useQuery({
    queryKey: queryKeys.addressLookup(
      userId,
      coord?.coordinate.lat ?? 0,
      coord?.coordinate.lng ?? 0,
    ),
    queryFn: ({ signal }) => {
      if (!coord) {
        throw new Error('Current location is not ready.');
      }
      return lookupAddress({ coordinate: coord.coordinate }, signal);
    },
    enabled: !!coord,
    staleTime: 5 * 60_000,
  });
  const isPending = locationStillPending({
    teslaLoading: teslaCurrent.isLoading,
    teslaData: teslaCurrent.data,
    deviceCoord: device.coord,
    lookupDone: device.lookupDone,
  });

  return useMemo(
    () =>
      currentLocationView({
        coord,
        source: locationSource(teslaCoord, device.coord),
        reverseAddress: reverse.data ?? undefined,
        isPending,
      }),
    [coord, device.coord, isPending, reverse.data, teslaCoord],
  );
}
