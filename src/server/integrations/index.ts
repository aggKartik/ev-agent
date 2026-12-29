import { registerProvider } from '#/server/modules/oauth/oauth-provider.registry';
import { teslaProvider } from '#/server/modules/tesla/clients/tesla-oauth.client';

/**
 * Explicit one-shot registration of every OAuth provider integration.
 *
 * Call this once during server startup. `registerProvider` is idempotent for
 * the same instance, so calling this multiple times in tests or hot-reload is
 * safe.
 */
export function registerAllProviders(): void {
  registerProvider(teslaProvider);
}
