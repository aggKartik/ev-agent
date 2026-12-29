import { Controller, Get } from '@nestjs/common';
import { CurrentDriver, type Driver } from '#/server/common/http/driver';
import { GetPlanningContextQuery } from './queries/get-planning-context.query';

@Controller('api')
export class PlanningContextController {
  constructor(private readonly getPlanningContext: GetPlanningContextQuery) {}

  @Get('planning-context')
  context(@CurrentDriver() driver: Driver) {
    return this.getPlanningContext.execute({ userId: driver.userId });
  }
}
