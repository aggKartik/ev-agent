import { clerkMiddleware } from '@clerk/express';
import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { RequestHandler } from 'express';
import { OAuthController } from '../oauth/oauth.controller';
import { authorizedParties, DriverGuard } from './driver.guard';
import { ProfileController } from './profile.controller';

@Module({
  controllers: [ProfileController, OAuthController],
  providers: [{ provide: APP_GUARD, useClass: DriverGuard }],
})
export class IdentityModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    const authenticate = clerkMiddleware({ authorizedParties });
    const middleware: RequestHandler = (request, response, next) => {
      if (!request.headers.cookie && !request.headers.authorization)
        return next();
      return authenticate(request, response, next);
    };
    consumer
      .apply(middleware)
      .exclude('api/oauth/providers')
      .forRoutes('api/{*path}');
  }
}
