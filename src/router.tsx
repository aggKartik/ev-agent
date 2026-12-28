import { createRouter as createTanStackRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';

function documentNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes));
}

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    // The server creates one router per request. TanStack restores the nonce
    // from the document during hydration.
    ssr:
      import.meta.env.SSR && import.meta.env.PROD
        ? { nonce: documentNonce() }
        : undefined,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
  });

  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
