import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { db } from './common/database';
import { HostController } from './common/http/host.controller';
import { PlanRunsModule } from './modules/plan/plan-runs.module';
import { PlanningInputsModule } from './modules/plan/planning-inputs.module';
import { TeslaModule } from './modules/tesla/tesla.module';
import { IdentityModule } from './modules/users/identity.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';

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
