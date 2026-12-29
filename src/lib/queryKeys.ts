import type { QueryClient } from '@tanstack/react-query';

export type IdentityScope = string;

export const queryKeys = {
  me: (userId: IdentityScope) => ['identity', userId, 'me'] as const,
  vehicle: (userId: IdentityScope) => ['identity', userId, 'vehicle'] as const,
  connections: (userId: IdentityScope, provider: string) =>
    ['identity', userId, 'connections', provider] as const,
  providers: () => ['oauth', 'providers'] as const,
  fleet: (userId: IdentityScope) => ['identity', userId, 'fleet'] as const,
  teslaLocation: (userId: IdentityScope) =>
    ['identity', userId, 'tesla', 'location'] as const,
  teslaSuggestion: (userId: IdentityScope) =>
    ['identity', userId, 'tesla', 'suggestion'] as const,
  teslaNavigation: (userId: IdentityScope) =>
    ['identity', userId, 'tesla', 'navigation'] as const,
  planningContext: (userId: IdentityScope) =>
    ['identity', userId, 'planning-context'] as const,
  addressSuggestions: (
    userId: IdentityScope,
    query: string,
    sessionToken: string,
  ) =>
    ['identity', userId, 'address-suggestions', query, sessionToken] as const,
  addressLookup: (userId: IdentityScope, lat: number, lng: number) =>
    ['identity', userId, 'address-lookups', lat, lng] as const,
  planRun: (userId: IdentityScope, runId: string) =>
    ['identity', userId, 'plan-runs', runId] as const,
};

export async function invalidateProfile(
  queryClient: QueryClient,
  userId: IdentityScope,
) {
  await queryClient.invalidateQueries({ queryKey: queryKeys.me(userId) });
}

export async function invalidateVehicle(
  queryClient: QueryClient,
  userId: IdentityScope,
) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.vehicle(userId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.me(userId) }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.planningContext(userId),
    }),
  ]);
}

export async function invalidateOnboarding(
  queryClient: QueryClient,
  userId: IdentityScope,
) {
  await Promise.all([
    invalidateProfile(queryClient, userId),
    invalidateVehicle(queryClient, userId),
    invalidateConnections(queryClient, userId),
    invalidateFleet(queryClient, userId),
  ]);
}

export async function invalidatePlanContext(
  queryClient: QueryClient,
  userId: IdentityScope,
) {
  await queryClient.invalidateQueries({
    queryKey: queryKeys.planningContext(userId),
  });
}

export async function invalidateConnections(
  queryClient: QueryClient,
  userId: IdentityScope,
  provider?: string,
) {
  await queryClient.invalidateQueries({
    queryKey: provider
      ? queryKeys.connections(userId, provider)
      : ['identity', userId, 'connections'],
  });
}

export async function invalidateFleet(
  queryClient: QueryClient,
  userId: IdentityScope,
) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.fleet(userId) }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.teslaLocation(userId),
    }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.teslaSuggestion(userId),
    }),
  ]);
}

/** Drop every identity-scoped cache entry after sign-out. */
export function clearIdentityQueries(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: ['identity'] });
}
