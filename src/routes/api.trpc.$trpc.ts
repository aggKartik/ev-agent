import { createFileRoute } from '@tanstack/react-router';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { withPrivateNoStore } from '#/lib/privateCache';
import { createContext } from '#/server/platform/context';
import { appRouter } from '#/server/platform/trpc/router';

async function handleTrpc(request: Request) {
  const response = await fetchRequestHandler({
    endpoint: '/api/trpc',
    req: request,
    router: appRouter,
    createContext,
  });
  return withPrivateNoStore(response);
}

export const Route = createFileRoute('/api/trpc/$trpc')({
  server: {
    handlers: {
      GET: async ({ request }) => handleTrpc(request),
      POST: async ({ request }) => handleTrpc(request),
    },
  },
});
