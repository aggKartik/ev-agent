import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { useBrowserApi } from '#/client/features/api/browserApi';
import { lookupAddress, suggestAddresses } from '#/client/lib/api';
import { queryKeys } from '#/client/lib/queryKeys';
import { generateSessionToken } from '#/client/lib/sessionToken';
import type { Coordinate } from '#/shared/geo/coordinate';
import type { AddressSuggestion } from '#/shared/http/addresses';
import type { PlanAddress } from '#/shared/plan/contracts';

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
