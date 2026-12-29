import { env } from '#/server/common/config/env';

/** Browser origins allowed to present a Clerk session or cookie write. */
export const authorizedParties =
  env.NODE_ENV === 'production'
    ? ['https://ev-agent.com']
    : ['http://localhost:3000', 'http://127.0.0.1:3000']; // pragma: allowlist secret
