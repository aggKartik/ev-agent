import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';

@Injectable()
export class HasVehicleQuery {
  constructor(private readonly db: Kysely<Database>) {}

  async execute({ userId }: { userId: number }): Promise<boolean> {
    const row = await this.db
      .selectFrom('vehicles')
      .select('id')
      .where('userId', '=', userId)
      .executeTakeFirst();
    return row !== undefined;
  }
}
