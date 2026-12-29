import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { PlanRunsModule } from './modules/plan/plan-runs.module';
import { PlanningInputsModule } from './modules/plan/planning-inputs.module';
import { TeslaModule } from './modules/tesla/tesla.module';
import { IdentityModule } from './modules/users/identity.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';
import { db } from './platform/db';
import { HostController } from './platform/http/host.controller';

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
