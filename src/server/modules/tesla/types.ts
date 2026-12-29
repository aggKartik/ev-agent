import type { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';

export type TeslaAuthedContext = {
  db: Kysely<Database>;
  userId: number;
};
