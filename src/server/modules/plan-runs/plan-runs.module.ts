import { Module } from '@nestjs/common';
import { PlannerModule } from '../planner/planner.module';
import { CancelPlanRunCommand } from './commands/cancel-plan-run.command';
import { ClaimPlanRunCommand } from './commands/claim-plan-run.command';
import { CreatePlanRunCommand } from './commands/create-plan-run.command';
import { ExpireStalePlanRunsCommand } from './commands/expire-stale-plan-runs.command';
import { FinishPlanRunCommand } from './commands/finish-plan-run.command';
import { PlanRunExecutor } from './plan-run-executor.service';
import { PlanRunsController } from './plan-runs.controller';
import { GetPlanRunStatusQuery } from './queries/get-plan-run-status.query';

@Module({
  imports: [PlannerModule],
  controllers: [PlanRunsController],
  providers: [
    CreatePlanRunCommand,
    ClaimPlanRunCommand,
    CancelPlanRunCommand,
    FinishPlanRunCommand,
    ExpireStalePlanRunsCommand,
    GetPlanRunStatusQuery,
    PlanRunExecutor,
  ],
  exports: [
    CreatePlanRunCommand,
    ClaimPlanRunCommand,
    CancelPlanRunCommand,
    FinishPlanRunCommand,
    ExpireStalePlanRunsCommand,
    GetPlanRunStatusQuery,
    PlanRunExecutor,
  ],
})
export class PlanRunsModule {}
