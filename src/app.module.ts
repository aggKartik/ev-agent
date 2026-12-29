import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { PlanRunsModule } from './server/modules/plan/plan-runs.module';
import { PlanningInputsModule } from './server/modules/plan/planning-inputs.module';
import { TeslaModule } from './server/modules/tesla/tesla.module';
import { IdentityModule } from './server/modules/users/identity.module';
import { VehiclesModule } from './server/modules/vehicles/vehicles.module';
import { db } from './server/platform/db';
import { HostController } from './server/platform/http/host.controller';

@Module({
  imports: [
    IdentityModule,
    VehiclesModule,
    TeslaModule,
    PlanningInputsModule,
    PlanRunsModule,
  ],
  controllers: [HostController],
})
export class AppModule implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await db.destroy();
  }
}
