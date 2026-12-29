import type { Kysely } from 'kysely';
import { describe, expect, it } from 'vitest';
import type { Database } from '#/server/common/database/types';
import { CheckHealthQuery } from '#/server/modules/health/queries/check-health.query';

describe('CheckHealthQuery', () => {
  it('pings the database without writing', async () => {
    const calls: string[] = [];
    const db = {
      selectNoFrom: () => ({
        execute: async () => {
          calls.push('select');
          return [];
        },
      }),
    } as unknown as Kysely<Database>;

    await expect(new CheckHealthQuery(db).execute()).resolves.toBeUndefined();
    expect(calls).toEqual(['select']);
  });
});
