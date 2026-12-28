import {
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server';
import { createServerEntry } from '@tanstack/react-start/server-entry';
import { contentSecurityPolicy } from '#/server/platform/browserSecurity';

export default createServerEntry({
  fetch: createStartHandler((context) => {
    if (import.meta.env.PROD) {
      const nonce = context.router.options.ssr?.nonce;
      if (!nonce) throw new Error('Missing document nonce');
      context.responseHeaders.set(
        'Content-Security-Policy',
        contentSecurityPolicy(nonce),
      );
    }
    return defaultStreamHandler(context);
  }),
});
