import { Global, Module } from '@nestjs/common';
import { Kysely } from 'kysely';
import { db } from './database';
import type { Database } from './database/types';

/**
 * Hands out the existing process pool. The `db` export is a lazy proxy, so
 * returning it keeps one pool while call sites still import `db` directly.
 * Commands and queries can declare `constructor(private readonly db: Kysely<Database>)`.
 */
@Global()
@Module({
  providers: [
    {
      provide: Kysely,
      useFactory: (): Kysely<Database> => db,
    },
  ],
  exports: [Kysely],
})
export class CommonModule {}
