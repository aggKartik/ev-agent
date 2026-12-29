import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { encryptToken } from '../helpers/crypto';
import { resolveOAuthRedirectUri } from '../helpers/redirect-uri';
import { completeAuthorization } from '../oauth-authorization';
import type { OAuthProvider, TokenSet } from '../types';

async function writeLinkedOAuthAccount(
  db: Kysely<Database>,
  provider: string,
  userId: number,
  tokens: TokenSet,
): Promise<void> {
  const access = encryptToken(tokens.accessToken);
  const refresh = encryptToken(tokens.refreshToken);
  const now = new Date();

  await db
    .insertInto('oauthAccounts')
    .values({
      provider,
      userId,
      remoteAccountId: tokens.remoteAccountId ?? null,
      accessTokenCiphertext: access.ciphertext,
      accessTokenIv: access.iv,
      accessTokenTag: access.tag,
      refreshTokenCiphertext: refresh.ciphertext,
      refreshTokenIv: refresh.iv,
      refreshTokenTag: refresh.tag,
      scope: tokens.scope,
      expiresAt: tokens.expiresAt,
      updatedAt: now,
    })
    .onConflict((oc) =>
      oc.columns(['provider', 'userId']).doUpdateSet({
        remoteAccountId: tokens.remoteAccountId ?? null,
        accessTokenCiphertext: access.ciphertext,
        accessTokenIv: access.iv,
        accessTokenTag: access.tag,
        refreshTokenCiphertext: refresh.ciphertext,
        refreshTokenIv: refresh.iv,
        refreshTokenTag: refresh.tag,
        scope: tokens.scope,
        expiresAt: tokens.expiresAt,
        updatedAt: now,
      }),
    )
    .execute();
}

/**
 * Finish the provider callback for an already-resolved internal driver.
 * Ownership uses `userId`; the Clerk id only binds the signed state.
 */
@Injectable()
export class CompleteAuthorizationCommand {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({
    provider,
    clerkUserId,
    userId,
    code,
    state,
    codeVerifier,
    cookieState,
    cookieClerkUserId,
  }: {
    provider: OAuthProvider;
    clerkUserId: string;
    userId: number;
    code: string;
    state: string;
    codeVerifier: string;
    cookieState: string;
    cookieClerkUserId: string;
  }): Promise<void> {
    const { tokens } = await completeAuthorization({
      provider,
      clerkUserId,
      redirectUri: resolveOAuthRedirectUri(provider.slug),
      code,
      state,
      codeVerifier,
      cookieState,
      cookieClerkUserId,
    });
    await writeLinkedOAuthAccount(this.db, provider.slug, userId, tokens);
  }
}
