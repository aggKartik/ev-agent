import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { useBrowserApi } from '#/features/api/browserApi';
import { lookupAddress, suggestAddresses } from '#/lib/api';
import type { Coordinate } from '#/lib/geoTypes';
import { queryKeys } from '#/lib/queryKeys';
import type { AddressSuggestion } from '#/shared/http/addresses';
import type { PlanAddress } from '#/shared/plan/contracts';

function generateSessionToken(): string {
  if (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.crypto?.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `s_${Math.random().toString(36).slice(2)}_${Date.now()}`;
}

export function useRetrieveAddressRest(
  onSelect: (address: PlanAddress) => void,
) {
  const sessionTokenRef = useRef<string>(generateSessionToken());

  const retrieveAndSelect = useCallback(
    async (providerId: string) => {
      const sessionToken = sessionTokenRef.current;
      try {
        const address = await lookupAddress({ providerId, sessionToken });
        sessionTokenRef.current = generateSessionToken();
        if (address) onSelect(address);
      } catch (err) {
        console.error('address lookup failed', err);
      }
    },
    [onSelect],
  );

  return { retrieveAndSelect, sessionTokenRef };
}

export function useAddressSuggestionsRest(args: {
  debouncedQuery: string;
  enabled: boolean;
  proximity: Coordinate | undefined;
  sessionToken: string;
}): {
  data: AddressSuggestion[] | undefined;
  isFetching: boolean;
} {
  const { userId } = useBrowserApi();
  const query = useQuery({
    queryKey: queryKeys.addressSuggestions(
      userId ?? 'anonymous',
      args.debouncedQuery,
      args.sessionToken,
    ),
    queryFn: ({ signal }) =>
      suggestAddresses(
        {
          query: args.debouncedQuery,
          sessionToken: args.sessionToken,
          proximity: args.proximity,
        },
        signal,
      ),
    enabled: args.enabled && Boolean(userId),
    staleTime: 60_000,
    placeholderData: (previousData) => previousData,
  });
  return { data: query.data, isFetching: query.isFetching };
}
