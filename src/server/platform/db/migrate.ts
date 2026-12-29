import { runMigrations } from './runMigrations';

runMigrations('up').catch((error) => {
  console.error('Failed to run migrations.');
  console.error(error);
  process.exit(1);
});
