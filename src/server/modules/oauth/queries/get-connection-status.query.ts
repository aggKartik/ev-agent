import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import type { OAuthProvider } from '../types';

export type LinkedStatus = {
  linked: boolean;
  scope: string | null;
  expiresAt: Date | null;
};

@Injectable()
export class GetConnectionStatusQuery {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({
    provider,
    userId,
  }: {
    provider: OAuthProvider;
    userId: number;
  }): Promise<LinkedStatus> {
    const row = await this.db
      .selectFrom('oauthAccounts')
      .select(['scope', 'expiresAt'])
      .where('provider', '=', provider.slug)
      .where('userId', '=', userId)
      .executeTakeFirst();

    if (!row || provider.acceptsScope?.(row.scope) === false) {
      return { linked: false, scope: null, expiresAt: null };
    }
    return {
      linked: true,
      scope: row.scope,
      expiresAt: new Date(row.expiresAt),
    };
  }
}
