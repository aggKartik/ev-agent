import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { Database } from '#/server/common/database/types';

/** Render HTTP health checks fail if the handler takes longer than 5 seconds. */
const HEALTH_TIMEOUT_MS = 4_000;

@Injectable()
export class CheckHealthQuery {
  constructor(private readonly db: Kysely<Database>) {}

  async execute(): Promise<void> {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.db.selectNoFrom((eb) => eb.lit(1).as('one')).execute(),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            reject(new Error('database health check timed out'));
          }, HEALTH_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  }
}
