import { useAuth } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { clearIdentityQueries } from '#/client/lib/queryKeys';
import { setClerkSession } from './clerkSession';

export function ClerkSessionSync() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const queryClient = useQueryClient();
  const previousUserId = useRef<string | null>(null);

  // Publish during render so route beforeLoad cannot run against a stale
  // unloaded snapshot while ClerkSessionSync's effect is still queued.
  setClerkSession({
    isLoaded,
    isSignedIn: Boolean(isSignedIn),
    userId: userId ?? null,
  });

  useEffect(() => {
    syncClerkSession({
      isLoaded,
      isSignedIn: Boolean(isSignedIn),
      userId: userId ?? null,
      previousUserId,
      queryClient,
    });
  }, [isLoaded, isSignedIn, queryClient, userId]);

  return null;
}

function syncClerkSession(args: {
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
  previousUserId: { current: string | null };
  queryClient: ReturnType<typeof useQueryClient>;
}) {
  setClerkSession({
    isLoaded: args.isLoaded,
    isSignedIn: args.isSignedIn,
    userId: args.userId,
  });
  if (!args.isLoaded) return;
  if (args.previousUserId.current && !args.userId) {
    clearIdentityQueries(args.queryClient);
  }
  args.previousUserId.current = args.userId;
}
