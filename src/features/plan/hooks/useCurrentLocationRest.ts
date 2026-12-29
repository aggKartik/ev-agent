import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type {
  CurrentLocation,
  CurrentLocationSource,
} from '#/features/plan/hooks/useCurrentLocation';
import { getTeslaLocation, lookupAddress } from '#/lib/api';
import { queryKeys } from '#/lib/queryKeys';
import type { Coordinate, PlanAddress } from '#/shared/plan/contracts';

type LocatedCoordinate = {
  coordinate: Coordinate;
  asOf: string;
};

function toTeslaCoordinate(
  location:
    | {
        lat: number;
        lng: number;
        asOf: string | null;
      }
    | null
    | undefined,
): LocatedCoordinate | null {
  if (!location) return null;
  return {
    coordinate: { lat: location.lat, lng: location.lng },
    asOf: location.asOf ?? new Date().toISOString(),
  };
}

function useDeviceCoordinate(args: {
  teslaLoading: boolean;
  teslaCoord: LocatedCoordinate | null;
}): { coord: LocatedCoordinate | null; lookupDone: boolean } {
  const { teslaLoading, teslaCoord } = args;
  const [coord, setCoord] = useState<LocatedCoordinate | null>(null);
  const [lookupDone, setLookupDone] = useState(false);

  useEffect(() => {
    const shouldLookup =
      typeof window !== 'undefined' &&
      !teslaLoading &&
      !teslaCoord &&
      !coord &&
      !lookupDone;
    if (!shouldLookup) return;

    const geolocation = navigator.geolocation;
    if (!geolocation) {
      setLookupDone(true);
      return;
    }

    geolocation.getCurrentPosition(
      (position) => {
        setCoord({
          coordinate: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
          asOf: new Date(position.timestamp).toISOString(),
        });
        setLookupDone(true);
      },
      () => {
        setLookupDone(true);
      },
      { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: 10_000 },
    );
  }, [coord, lookupDone, teslaCoord, teslaLoading]);

  return { coord, lookupDone };
}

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
  const source: CurrentLocationSource = teslaCoord
    ? 'tesla'
    : device.coord
      ? 'device'
      : null;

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

  const isPending =
    teslaCurrent.isLoading ||
    (!teslaCurrent.data && !device.coord && !device.lookupDone);

  return useMemo(() => {
    if (!coord) return { address: null, source: null, asOf: null, isPending };
    const reverseAddress = (reverse.data ?? undefined) as
      | PlanAddress
      | undefined;
    const address = reverseAddress ?? {
      full: source === 'tesla' ? 'Tesla GPS fix' : 'Current location',
      coordinate: coord.coordinate,
    };
    return { address, source, asOf: coord.asOf, isPending };
  }, [coord, isPending, reverse.data, source]);
}
