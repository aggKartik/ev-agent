import { migrationDb } from '#/server/common/database/migrationDb';
import { ExpireStalePlanRunsCommand } from '#/server/modules/plan-runs/commands/expire-stale-plan-runs.command';

async function purgeExpiredRuns() {
  const db = migrationDb();
  try {
    await new ExpireStalePlanRunsCommand(db).execute();
    console.log('Expired trip reservations cleared.');
  } finally {
    await db.destroy();
  }
}

purgeExpiredRuns().catch(() => {
  console.error('Could not clear expired trip reservations.');
  process.exitCode = 1;
});
