import { Module } from '@nestjs/common';
import { TeslaModule } from '../tesla/tesla.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { SelectVehicleCommand } from './commands/select-vehicle.command';
import { OnboardingController } from './onboarding.controller';

@Module({
  imports: [TeslaModule, VehiclesModule],
  controllers: [OnboardingController],
  providers: [SelectVehicleCommand],
})
export class OnboardingModule {}
