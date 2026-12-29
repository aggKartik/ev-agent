import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  clearIdentityQueries,
  invalidateFleet,
  invalidateOnboarding,
  invalidatePlanContext,
  invalidateProfile,
  invalidateVehicle,
  queryKeys,
} from '#/client/lib/queryKeys';

describe('identity query keys', () => {
  it('scopes keys by signed-in user id', () => {
    expect(queryKeys.me('user_a')).not.toEqual(queryKeys.me('user_b'));
    expect(queryKeys.fleet('user_a')[1]).toBe('user_a');
  });

  it('invalidates profile, vehicle, plan context, connections, and fleet', async () => {
    const queryClient = new QueryClient();
    const userId = 'user_a';
    queryClient.setQueryData(queryKeys.me(userId), { firstName: 'Ada' });
    queryClient.setQueryData(queryKeys.vehicle(userId), { vehicle: null });
    queryClient.setQueryData(queryKeys.planningContext(userId), {});
    queryClient.setQueryData(queryKeys.connections(userId, 'tesla'), {
      linked: true,
    });
    queryClient.setQueryData(queryKeys.fleet(userId), { vehicles: [] });

    await invalidateProfile(queryClient, userId);
    expect(queryClient.getQueryState(queryKeys.me(userId))?.isInvalidated).toBe(
      true,
    );

    await invalidateVehicle(queryClient, userId);
    expect(
      queryClient.getQueryState(queryKeys.vehicle(userId))?.isInvalidated,
    ).toBe(true);
    expect(
      queryClient.getQueryState(queryKeys.planningContext(userId))
        ?.isInvalidated,
    ).toBe(true);

    await invalidatePlanContext(queryClient, userId);
    await invalidateFleet(queryClient, userId);
    expect(
      queryClient.getQueryState(queryKeys.fleet(userId))?.isInvalidated,
    ).toBe(true);

    await invalidateOnboarding(queryClient, userId);
    expect(
      queryClient.getQueryState(queryKeys.connections(userId, 'tesla'))
        ?.isInvalidated,
    ).toBe(true);
  });

  it('clears identity queries on sign-out', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.me('user_a'), { firstName: 'Ada' });
    queryClient.setQueryData(queryKeys.providers(), []);
    clearIdentityQueries(queryClient);
    expect(queryClient.getQueryData(queryKeys.me('user_a'))).toBeUndefined();
    expect(queryClient.getQueryData(queryKeys.providers())).toEqual([]);
  });
});
