import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { TeslaModule } from './server/modules/tesla/tesla.module';
import { IdentityModule } from './server/modules/users/identity.module';
import { VehiclesModule } from './server/modules/vehicles/vehicles.module';
import { db } from './server/platform/db';
import { HostController } from './server/platform/http/host.controller';

@Module({
  imports: [IdentityModule, VehiclesModule, TeslaModule],
  controllers: [HostController],
})
export class AppModule implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await db.destroy();
  }
}
