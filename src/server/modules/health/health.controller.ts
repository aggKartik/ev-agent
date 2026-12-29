import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '#/server/common/http/driver';
import { PRIVATE_NO_STORE } from '#/server/common/http/privateCache';
import { CheckHealthQuery } from './queries/check-health.query';

@Controller()
export class HealthController {
  constructor(private readonly checkHealth: CheckHealthQuery) {}

  @Public()
  @Get('health')
  async health(@Res() response: Response) {
    try {
      await this.checkHealth.execute();
      response.status(200).set('Cache-Control', PRIVATE_NO_STORE).json({
        ok: true,
      });
    } catch {
      response.status(503).set('Cache-Control', PRIVATE_NO_STORE).json({
        ok: false,
      });
    }
  }
}
