import { useCallback, useRef } from 'react';
import type { Coordinate } from '#/lib/geoTypes';
import { generateSessionToken } from '#/lib/sessionToken';
import { trpc } from '#/lib/trpc';
import type { PlanAddress } from '#/shared/plan/contracts';
import {
  type PlanAddressFieldProps,
  PlanAddressFieldView,
} from './PlanAddressField';

function useRetrieveAddressStart(onSelect: (address: PlanAddress) => void) {
  const utils = trpc.useUtils();
  const sessionTokenRef = useRef<string>(generateSessionToken());

  const retrieveAndSelect = useCallback(
    async (providerId: string) => {
      const sessionToken = sessionTokenRef.current;
      try {
        const address = await utils.plan.retrieveAddress.fetch({
          providerId,
          sessionToken,
        });
        sessionTokenRef.current = generateSessionToken();
        if (address) onSelect(address);
      } catch (err) {
        console.error('plan.retrieveAddress failed', err);
      }
    },
    [onSelect, utils.plan.retrieveAddress],
  );

  return { retrieveAndSelect, sessionTokenRef };
}

function useSuggestAddressesStart(args: {
  debouncedQuery: string;
  enabled: boolean;
  proximity: Coordinate | undefined;
  sessionToken: string;
}) {
  return trpc.plan.suggestAddresses.useQuery(
    {
      query: args.debouncedQuery,
      sessionToken: args.sessionToken,
      proximity: args.proximity,
    },
    {
      enabled: args.enabled,
      staleTime: 60_000,
      placeholderData: (previousData) => previousData,
    },
  );
}

export function PlanAddressFieldStart(props: PlanAddressFieldProps) {
  const retrieve = useRetrieveAddressStart(props.onSelect);
  return (
    <PlanAddressFieldView
      {...props}
      retrieveAndSelect={retrieve.retrieveAndSelect}
      sessionToken={retrieve.sessionTokenRef.current}
      useSuggest={useSuggestAddressesStart}
    />
  );
}
