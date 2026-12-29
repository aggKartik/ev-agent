import { useAuth } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { clearIdentityQueries } from '#/lib/queryKeys';
import { setClerkSession } from './clerkSession';

export function ClerkSessionSync() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const queryClient = useQueryClient();
  const previousUserId = useRef<string | null>(null);

  useEffect(() => {
    setClerkSession({
      isLoaded,
      isSignedIn: Boolean(isSignedIn),
      userId: userId ?? null,
    });
    if (!isLoaded) return;
    if (previousUserId.current && !userId) {
      clearIdentityQueries(queryClient);
    }
    previousUserId.current = userId ?? null;
  }, [isLoaded, isSignedIn, queryClient, userId]);

  return null;
}
