import { clerkMiddleware } from '@clerk/tanstack-react-start/server';
import { createMiddleware, createStart } from '@tanstack/react-start';
import {
  shouldSendPrivateNoStore,
  withPrivateNoStore,
} from '#/lib/privateCache';

const privateCacheMiddleware = createMiddleware().server(
  async ({ next, request }) => {
    const result = await next();
    if (!shouldSendPrivateNoStore(request, result.response)) {
      return result;
    }
    return {
      ...result,
      response: withPrivateNoStore(result.response),
    };
  },
);

export const startInstance = createStart(() => {
  return {
    requestMiddleware: [privateCacheMiddleware, clerkMiddleware()],
  };
});
