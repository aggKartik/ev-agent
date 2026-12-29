import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { OAuthTokenService } from '#/server/modules/oauth/oauth-token.service';
import {
  GetConnectionStatusQuery,
  type LinkedStatus,
} from '#/server/modules/oauth/queries/get-connection-status.query';
import type { OAuthProvider } from '#/server/modules/oauth/types';

export type { LinkedStatus };

/**
 * Thin wrappers around the OAuth query and token service so Tesla can keep
 * calling the old functions until that module is converted.
 */

export async function getLinkedStatus(
  db: Kysely<Database>,
  provider: OAuthProvider,
  userId: number,
): Promise<LinkedStatus> {
  return new GetConnectionStatusQuery(db).execute({ provider, userId });
}

export async function getFreshAccessToken(
  db: Kysely<Database>,
  provider: OAuthProvider,
  userId: number,
  requiredScope?: string,
): Promise<string> {
  return new OAuthTokenService(db).getFreshAccessToken(
    provider,
    userId,
    requiredScope,
  );
}
