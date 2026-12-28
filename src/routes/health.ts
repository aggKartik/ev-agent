import { createFileRoute } from '@tanstack/react-router';
import { healthResponse } from '#/server/platform/health';

export const Route = createFileRoute('/health')({
  server: {
    handlers: {
      GET: async () => healthResponse(),
    },
  },
});
