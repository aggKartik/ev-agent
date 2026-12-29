import { QueryClient } from '@tanstack/react-query';

/** Candidate SPA QueryClient. Mutations never retry automatically. */
export function createCandidateQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
