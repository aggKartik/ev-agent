import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { CheckHealthQuery } from './queries/check-health.query';

@Module({
  controllers: [HealthController],
  providers: [CheckHealthQuery],
})
export class HealthModule {}
