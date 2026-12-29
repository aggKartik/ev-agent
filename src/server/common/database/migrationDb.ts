import { z } from 'zod';
import { createDb } from './createDb';

// Importing the app singleton would also require the model and routing API keys.
export function migrationDb() {
  const url = z
    .url({ protocol: /^postgres(ql)?$/ })
    .parse(process.env.DATABASE_URL);
  return createDb(url, 'migration');
}
