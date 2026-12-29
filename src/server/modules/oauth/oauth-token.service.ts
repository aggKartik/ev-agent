import { Injectable } from '@nestjs/common';
import { Kysely, type Selectable } from 'kysely';
import type {
  Database,
  OAuthAccountTable,
} from '#/server/common/database/types';
import { NotLinkedError, OAuthError } from './errors';
import { decryptToken, encryptToken } from './helpers/crypto';
import type { OAuthProvider } from './types';

/**
 * Returns a valid access token, and refreshes and saves it when it is about
 * to expire. Tesla queries call this, so they can still trigger a token write.
 * That refresh is the one exception to "queries never write".
 */

/** Refresh when the stored access token has less than this time remaining. */
const REFRESH_WINDOW_MS = 60 * 1000;

@Injectable()
export class OAuthTokenService {
  constructor(private readonly db: Kysely<Database>) {}

  /**
   * Load the encrypted tokens for this user/provider, refresh if near expiry,
   * and return the plaintext access token. Never exposes the refresh token.
   *
   * Throws {@link NotLinkedError} if the user has no row for this provider.
   */
  async getFreshAccessToken(
    provider: OAuthProvider,
    userId: number,
    requiredScope?: string,
  ): Promise<string> {
    const account = await getLinkedAccount(this.db, provider.slug, userId);
    if (!account || provider.acceptsScope?.(account.scope) === false) {
      throw new NotLinkedError(provider.slug);
    }
    requireScope(account.scope, requiredScope);

    const accessToken = decryptToken({
      ciphertext: account.accessTokenCiphertext,
      iv: account.accessTokenIv,
      tag: account.accessTokenTag,
    });

    const expiresAtMs = new Date(account.expiresAt).getTime();
    if (expiresAtMs - Date.now() > REFRESH_WINDOW_MS) {
      return accessToken;
    }

    const refreshToken = decryptToken({
      ciphertext: account.refreshTokenCiphertext,
      iv: account.refreshTokenIv,
      tag: account.refreshTokenTag,
    });

    const rotated = await provider.refreshTokens({
      refreshToken,
      previousScope: account.scope,
    });

    const rotatedAccess = encryptToken(rotated.accessToken);
    const rotatedRefresh = encryptToken(rotated.refreshToken);

    await this.db
      .updateTable('oauthAccounts')
      .set((eb) => ({
        accessTokenCiphertext: rotatedAccess.ciphertext,
        accessTokenIv: rotatedAccess.iv,
        accessTokenTag: rotatedAccess.tag,
        refreshTokenCiphertext: rotatedRefresh.ciphertext,
        refreshTokenIv: rotatedRefresh.iv,
        refreshTokenTag: rotatedRefresh.tag,
        scope: rotated.scope,
        expiresAt: rotated.expiresAt,
        updatedAt: eb.fn('now'),
      }))
      .where('id', '=', account.id)
      .execute();

    // Persist the rotated refresh token even if consent narrowed mid-request.
    requireScope(rotated.scope, requiredScope);
    return rotated.accessToken;
  }
}

async function getLinkedAccount(
  db: Kysely<Database>,
  provider: string,
  userId: number,
): Promise<Selectable<OAuthAccountTable> | null> {
  const row = await db
    .selectFrom('oauthAccounts')
    .selectAll()
    .where('provider', '=', provider)
    .where('userId', '=', userId)
    .executeTakeFirst();

  return row ?? null;
}

function requireScope(granted: string, required?: string) {
  if (required && !granted.split(/\s+/).includes(required)) {
    throw new OAuthError(
      'insufficient_scope',
      'Reconnect your account to authorize this action.',
    );
  }
}
