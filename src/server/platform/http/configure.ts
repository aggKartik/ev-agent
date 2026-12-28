import type { INestApplication } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';
import { browserSecurityHeaders } from '../browserSecurity';
import { ProblemFilter } from './problem';

export function configureHttp(app: INestApplication) {
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set(browserSecurityHeaders);
    if (req.path.startsWith('/api/'))
      res.set('Cache-Control', 'private, no-store');
    next();
  });
  app.use(json({ type: ['application/json', 'application/merge-patch+json'] }));
  // biome-ignore lint/correctness/useHookAtTopLevel: Nest application configuration
  app.useGlobalFilters(new ProblemFilter());
}
