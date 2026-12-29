/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePersistVehicleOverridesRest } from '#/client/features/plan/hooks/usePersistVehicleOverridesRest';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';
import { p1Fixtures } from '#test/support/p1Fixtures';
import { queryWrapper } from '#test/support/queryHarness';
import { makePlanResult } from '#test/support/testFactories';

const profile: VehicleEnergyProfile = {
  ...p1Fixtures.vehicle.profile,
  connectorTypes: ['NACS'],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('usePersistVehicleOverridesRest', () => {
  it('skips the patch when there is no profile or nothing changed', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook(
      ({ current }: { current: VehicleEnergyProfile | null }) =>
        usePersistVehicleOverridesRest('user_a', current),
      {
        wrapper: queryWrapper(),
        initialProps: { current: null as VehicleEnergyProfile | null },
      },
    );

    act(() => {
      result.current(makePlanResult().request);
    });
    rerender({ current: profile });
    act(() => {
      result.current({
        ...makePlanResult().request,
        usableRangeMiles: profile.usableRangeMiles,
        batteryCapacityKWh: profile.batteryCapacityKWh,
        consumptionWhPerMile: profile.consumptionWhPerMile,
        connectorTypes: profile.connectorTypes,
        targetArrivalSocPercent: profile.preferences.targetArrivalSocPercent,
        postChargeSocPercent: profile.preferences.postChargeSocPercent,
      });
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('patches override and preference deltas', async () => {
    const fetchMock = vi.fn(async (_path: string) => {
      return new Response(JSON.stringify(p1Fixtures.vehicle), {
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(
      () => usePersistVehicleOverridesRest('user_a', profile),
      { wrapper: queryWrapper() },
    );

    act(() => {
      result.current({
        ...makePlanResult().request,
        usableRangeMiles: 210,
        targetArrivalSocPercent: 15,
      });
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/me/vehicle');
  });
});
