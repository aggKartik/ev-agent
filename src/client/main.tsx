import { ClerkProvider, useAuth } from '@clerk/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserApiProvider } from '#/client/features/api/browserApi';
import { css } from '#/styled-system/css';
import './styles/global.css';
import './styles.css';
import { hideBootShellWhenRootHasContent } from './bootShell';
import { ClerkSessionSync } from './ClerkSessionSync';
import { createCandidateQueryClient } from './queryClient';
import { createCandidateRouter } from './router';

const bodyClass = css({
  fontFamily: 'sans',
  fontSmoothing: 'antialiased',
  overflowWrap: 'anywhere',
  '&::selection': {
    background: 'hsl(250 85% 65% / 0.24)',
    color: 'hsl(0 0% 100%)',
  },
});

const mainClass = css({
  margin: '0 auto',
  padding: '2rem',
  paddingTop: '6rem',
  width: '100%',
});

function publishableKey(): string {
  const viteKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  return typeof viteKey === 'string' ? viteKey : '';
}

function CandidateApp({
  queryClient,
  router,
}: {
  queryClient: ReturnType<typeof createCandidateQueryClient>;
  router: ReturnType<typeof createCandidateRouter>;
}) {
  const { userId } = useAuth();
  return (
    <QueryClientProvider client={queryClient}>
      <ClerkSessionSync />
      <BrowserApiProvider value={{ mode: 'rest', userId: userId ?? null }}>
        <main className={`${bodyClass} ${mainClass}`}>
          <RouterProvider router={router} />
        </main>
      </BrowserApiProvider>
    </QueryClientProvider>
  );
}

function Root() {
  const [queryClient] = useState(() => createCandidateQueryClient());
  const [router] = useState(() => createCandidateRouter(queryClient));

  return (
    <StrictMode>
      <ClerkProvider
        publishableKey={publishableKey()}
        signInUrl="/sign-in"
        signUpUrl="/sign-up"
        signInForceRedirectUrl="/onboarding"
        signUpForceRedirectUrl="/onboarding"
      >
        <CandidateApp queryClient={queryClient} router={router} />
      </ClerkProvider>
    </StrictMode>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('Candidate root element #root is missing.');
}
hideBootShellWhenRootHasContent(root);
createRoot(root).render(<Root />);
