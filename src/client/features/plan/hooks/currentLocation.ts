import { useEffect, useState } from 'react';
import type { Coordinate } from '#/lib/geoTypes';
import type { PlanAddress } from '#/shared/plan/contracts';

export type CurrentLocationSource = 'tesla' | 'device' | null;

export type CurrentLocation = {
  address: PlanAddress | null;
  source: CurrentLocationSource;
  asOf: string | null;
  isPending: boolean;
};

export type LocatedCoordinate = {
  coordinate: Coordinate;
  asOf: string;
};

export function toTeslaCoordinate(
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

export function currentLocationView(args: {
  coord: LocatedCoordinate | null;
  source: CurrentLocationSource;
  reverseAddress: PlanAddress | undefined;
  isPending: boolean;
}): CurrentLocation {
  if (!args.coord) {
    return {
      address: null,
      source: null,
      asOf: null,
      isPending: args.isPending,
    };
  }
  return {
    address: args.reverseAddress ?? {
      full: args.source === 'tesla' ? 'Tesla GPS fix' : 'Current location',
      coordinate: args.coord.coordinate,
    },
    source: args.source,
    asOf: args.coord.asOf,
    isPending: args.isPending,
  };
}

export function locationStillPending(args: {
  teslaLoading: boolean;
  teslaData: unknown;
  deviceCoord: LocatedCoordinate | null;
  lookupDone: boolean;
}) {
  if (args.teslaLoading) return true;
  return !args.teslaData && !args.deviceCoord && !args.lookupDone;
}

export function locationSource(
  teslaCoord: LocatedCoordinate | null,
  deviceCoord: LocatedCoordinate | null,
): CurrentLocationSource {
  if (teslaCoord) return 'tesla';
  if (deviceCoord) return 'device';
  return null;
}

function shouldLookupDevice(args: {
  teslaLoading: boolean;
  teslaCoord: LocatedCoordinate | null;
  coord: LocatedCoordinate | null;
  lookupDone: boolean;
}) {
  return (
    typeof window !== 'undefined' &&
    !args.teslaLoading &&
    !args.teslaCoord &&
    !args.coord &&
    !args.lookupDone
  );
}

function lookupDeviceCoordinate(
  setCoord: (coord: LocatedCoordinate) => void,
  setLookupDone: (done: boolean) => void,
) {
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
}

export function useDeviceCoordinate(args: {
  teslaLoading: boolean;
  teslaCoord: LocatedCoordinate | null;
}): { coord: LocatedCoordinate | null; lookupDone: boolean } {
  const { teslaLoading, teslaCoord } = args;
  const [coord, setCoord] = useState<LocatedCoordinate | null>(null);
  const [lookupDone, setLookupDone] = useState(false);

  useEffect(() => {
    if (
      !shouldLookupDevice({
        teslaLoading,
        teslaCoord,
        coord,
        lookupDone,
      })
    ) {
      return;
    }
    lookupDeviceCoordinate(setCoord, setLookupDone);
  }, [coord, lookupDone, teslaCoord, teslaLoading]);

  return { coord, lookupDone };
}
