import type { Kysely } from 'kysely';
import type { Database } from '#/server/platform/db/types';

export type TeslaAuthedContext = {
  db: Kysely<Database>;
  userId: number;
};
