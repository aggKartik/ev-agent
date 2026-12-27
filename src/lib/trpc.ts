import {
  httpBatchLink,
  httpLink,
  httpSubscriptionLink,
  splitLink,
} from '@trpc/client';
import { createTRPCReact } from '@trpc/react-query';
import type { AppRouter } from '#/server/platform/trpc/router';

export const trpc = createTRPCReact<AppRouter>();

// Browser requests inherit the active deployment's cookies and protection.
const url = '/api/trpc';

export const trpcClient = trpc.createClient({
  links: [
    splitLink({
      condition: (op) => op.type === 'subscription',
      true: httpSubscriptionLink({ url }),
      false: splitLink({
        // Give each planner mutation an independent request deadline.
        condition: (op) =>
          op.path === 'plan.start' || op.path === 'plan.cancel',
        true: httpLink({ url }),
        false: httpBatchLink({ url }),
      }),
    }),
  ],
});
