import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FileMigrationProvider,
  type MigrationResult,
  Migrator,
  NO_MIGRATIONS,
} from 'kysely';
import { migrationDb } from './migrationDb';

function logResult(result: MigrationResult, action: string) {
  if (result.status === 'Success') {
    console.log(`migration "${result.migrationName}" ${action} successfully`);
    return;
  }

  if (result.status === 'Error') {
    console.error(`migration "${result.migrationName}" failed`);
    return;
  }

  console.log(`migration "${result.migrationName}" skipped`);
}

export async function runMigrations(direction: 'up' | 'down') {
  const db = migrationDb();
  const migrationFolder = fileURLToPath(
    new URL('./migrations/', import.meta.url),
  );

  try {
    const migrator = new Migrator({
      db,
      provider: new FileMigrationProvider({
        fs,
        path,
        migrationFolder,
      }),
    });

    const { error, results = [] } =
      direction === 'up'
        ? await migrator.migrateToLatest()
        : await migrator.migrateTo(NO_MIGRATIONS);

    logResults(results, direction);
    if (error) throw error;
  } finally {
    await db.destroy();
  }
}

function logResults(
  results: readonly MigrationResult[],
  direction: 'up' | 'down',
) {
  const action = { up: 'executed', down: 'rolled back' }[direction];
  for (const result of results) logResult(result, action);
  if (results.length) return;
  console.log(
    direction === 'up'
      ? 'No pending migrations.'
      : 'No applied migrations to roll back.',
  );
}
