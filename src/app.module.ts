import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Module,
  type OnApplicationShutdown,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { registerAllProviders } from './server/integrations';
import { db } from './server/platform/db';
import { PUBLIC_ROUTE } from './server/platform/http/driver';
import { HostController } from './server/platform/http/host.controller';

@Injectable()
class DriverGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (Reflect.getMetadata(PUBLIC_ROUTE, context.getHandler())) return true;
    throw new UnauthorizedException();
  }
}

@Module({
  controllers: [HostController],
  providers: [{ provide: APP_GUARD, useClass: DriverGuard }],
})
export class AppModule implements OnApplicationShutdown {
  constructor() {
    registerAllProviders();
  }
  async onApplicationShutdown() {
    await db.destroy();
  }
}
