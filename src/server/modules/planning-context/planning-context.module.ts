import { Module } from '@nestjs/common';
import { TeslaModule } from '../tesla/tesla.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { PlanningContextController } from './planning-context.controller';
import { GetPlanningContextQuery } from './queries/get-planning-context.query';

@Module({
  imports: [TeslaModule, VehiclesModule],
  controllers: [PlanningContextController],
  providers: [GetPlanningContextQuery],
})
export class PlanningContextModule {}
