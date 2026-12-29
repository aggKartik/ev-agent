import { clerkMiddleware } from '@clerk/express';
import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { RequestHandler } from 'express';
import { ClerkClient } from './clients/clerk.client';
import { EnsureDriverCommand } from './commands/ensure-driver.command';
import { DriverGuard } from './guards/driver.guard';
import { authorizedParties } from './helpers/authorized-parties';

@Module({
  providers: [
    ClerkClient,
    EnsureDriverCommand,
    DriverGuard,
    { provide: APP_GUARD, useExisting: DriverGuard },
  ],
  exports: [ClerkClient, EnsureDriverCommand, DriverGuard],
})
export class AuthModule implements NestModule {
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
