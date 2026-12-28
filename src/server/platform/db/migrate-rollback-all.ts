import { runMigrations } from './runMigrations';

runMigrations('down').catch((error) => {
  console.error('Failed to roll back migrations.');
  console.error(error);
  process.exit(1);
});
