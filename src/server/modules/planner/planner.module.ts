import { Module } from '@nestjs/common';
import { EvRoutingModule } from '../ev-routing/ev-routing.module';
import { TripPlannerService } from './trip-planner.service';

@Module({
  imports: [EvRoutingModule],
  providers: [TripPlannerService],
  exports: [TripPlannerService],
})
export class PlannerModule {}
