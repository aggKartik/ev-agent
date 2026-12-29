import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { IdentityModule } from './server/modules/users/identity.module';
import { db } from './server/platform/db';
import { HostController } from './server/platform/http/host.controller';

@Module({
  imports: [IdentityModule],
  controllers: [HostController],
})
export class AppModule implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await db.destroy();
  }
}
