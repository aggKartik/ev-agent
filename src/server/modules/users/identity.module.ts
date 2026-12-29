import { clerkMiddleware } from '@clerk/express';
import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { RequestHandler } from 'express';
import { registerAllProviders } from '#/server/integrations';
import { OAuthController } from '../oauth/oauth.controller';
import { authorizedParties } from './authorizedParties';
import { DriverGuard } from './driver.guard';
import { ProfileController } from './profile.controller';

/**
 * Nest identity, profile, and OAuth REST. Export this module from AppModule
 * and remove the P2 default-deny `APP_GUARD` in `src/server/app.module.ts`. This
 * module registers the real `DriverGuard` globally once imported.
 */
@Module({
  controllers: [ProfileController, OAuthController],
  providers: [DriverGuard, { provide: APP_GUARD, useExisting: DriverGuard }],
  exports: [DriverGuard],
})
export class IdentityModule implements NestModule {
  constructor() {
    registerAllProviders();
  }

  configure(consumer: MiddlewareConsumer) {
    const authenticate = clerkMiddleware({ authorizedParties });
    const middleware: RequestHandler = (request, response, next) => {
      if (!request.headers.cookie && !request.headers.authorization) {
        return next();
      }
      return authenticate(request, response, next);
    };
    consumer
      .apply(middleware)
      .exclude('api/oauth/providers')
      .forRoutes('api/{*path}');
  }
}
