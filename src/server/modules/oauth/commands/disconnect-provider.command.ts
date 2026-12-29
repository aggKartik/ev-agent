import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';
import { invalidate as invalidateTeslaFleetCache } from '#/server/integrations/tesla/fleet/cache';

@Injectable()
export class DisconnectProviderCommand {
  constructor(private readonly db: Kysely<Database>) {}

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
    if (providerSlug === 'tesla') {
      invalidateTeslaFleetCache(userId);
    }
  }
}
