import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { CommonModule } from './common/common.module';
import { db } from './common/database';
import { HostController } from './common/http/host.controller';
import { AddressesModule } from './modules/addresses/addresses.module';
import { AuthModule } from './modules/auth/auth.module';
import { EvRoutingModule } from './modules/ev-routing/ev-routing.module';
import { OAuthModule } from './modules/oauth/oauth.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { PlanRunsModule } from './modules/plan-runs/plan-runs.module';
import { PlannerModule } from './modules/planner/planner.module';
import { PlanningContextModule } from './modules/planning-context/planning-context.module';
import { ProfileModule } from './modules/profile/profile.module';
import { TeslaModule } from './modules/tesla/tesla.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';

@Module({
  imports: [
    CommonModule,
    AuthModule,
    ProfileModule,
    OAuthModule,
    VehiclesModule,
    TeslaModule,
    OnboardingModule,
    AddressesModule,
    PlanningContextModule,
    EvRoutingModule,
    PlannerModule,
    PlanRunsModule,
  ],
  controllers: [HostController],
})
export class AppModule implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await db.destroy();
  }
}
