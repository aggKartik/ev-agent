import { useMemo } from 'react';
import {
  type CurrentLocation,
  currentLocationView,
  locationSource,
  locationStillPending,
  toTeslaCoordinate,
  useDeviceCoordinate,
} from '#/features/plan/hooks/currentLocation';
import { trpc } from '#/lib/trpc';

/**
 * Resolve the **Driver**'s current location for the START field, in this
 * priority (Q7):
 *
 *   1. Tesla Fleet `drive_state.gps` when the vehicle is awake.
 *   2. `navigator.geolocation` once the user grants permission.
 *   3. Nothing — the START field stays empty and the chip is hidden.
 */
export function useCurrentLocation(): CurrentLocation {
  const teslaCurrent = trpc.tesla.currentLocation.useQuery(undefined, {
    staleTime: 5 * 60_000,
    retry: false,
  });
  const teslaCoord = toTeslaCoordinate(teslaCurrent.data);
  const device = useDeviceCoordinate({
    teslaLoading: teslaCurrent.isLoading,
    teslaCoord,
  });
  const coord = teslaCoord ?? device.coord;
  const reverse = trpc.plan.reverseGeocode.useQuery(
    coord
      ? { coordinate: coord.coordinate }
      : { coordinate: { lat: 0, lng: 0 } },
    {
      enabled: !!coord,
      staleTime: 5 * 60_000,
    },
  );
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
        reverseAddress: reverse.data ?? undefined,
        source: locationSource(teslaCoord, device.coord),
        isPending,
      }),
    [coord, device.coord, isPending, reverse.data, teslaCoord],
  );
}
