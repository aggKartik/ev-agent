import { migrationDb } from '#/server/common/database/migrationDb';
import { purgeExpiredPlanRuns } from '#/server/modules/plan/runStore';

async function purgeExpiredRuns() {
  const db = migrationDb();
  try {
    await purgeExpiredPlanRuns(db);
    console.log('Expired trip reservations cleared.');
  } finally {
    await db.destroy();
  }
}

purgeExpiredRuns().catch(() => {
  console.error('Could not clear expired trip reservations.');
  process.exitCode = 1;
});
