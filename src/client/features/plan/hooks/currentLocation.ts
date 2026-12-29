import { useEffect, useState } from 'react';
import type { LocatedCoordinate } from '#/client/features/plan/helpers/currentLocation';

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
