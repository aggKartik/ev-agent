import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { OAuthProviderRegistry } from '../oauth-provider.registry';

@Injectable()
export class DisconnectProviderCommand {
  constructor(
    private readonly db: Kysely<Database>,
    private readonly registry: OAuthProviderRegistry,
  ) {}

  async execute({
    providerSlug,
    userId,
  }: {
    providerSlug: string;
    userId: number;
  }): Promise<void> {
    await this.db
      .deleteFrom('oauthAccounts')
      .where('provider', '=', providerSlug)
      .where('userId', '=', userId)
      .execute();
    await this.registry.tryGetBySlug(providerSlug)?.onDisconnect?.(userId);
  }
}
