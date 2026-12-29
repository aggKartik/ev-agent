import { Module } from '@nestjs/common';
import { PlanRunsController } from './plan-runs.controller';

@Module({ controllers: [PlanRunsController] })
export class PlanRunsModule {}
