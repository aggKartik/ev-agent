import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Kysely } from 'kysely';
import { env } from '#/server/common/config/env';
import type { Database } from '#/server/common/database/types';
import { Public } from './driver';
import { healthResponse, pingDatabase } from './health';

@Controller()
export class HostController {
  constructor(private readonly database: Kysely<Database>) {}

  @Public()
  @Get('health')
  async health(@Res() response: Response) {
    const check = await healthResponse(() => pingDatabase(this.database));
    response
      .status(check.status)
      .set('Cache-Control', 'private, no-store')
      .json(await check.json());
  }

  @Public()
  @Get('.well-known/appspecific/com.tesla.3p.public-key.pem')
  key(@Res() response: Response) {
    const pem = env.TESLA_FLEET_PUBLIC_KEY_PEM;
    response.type('text/plain');
    if (!pem?.trim()) {
      response.status(503).send('Tesla Fleet public key is not configured.');
      return;
    }
    response
      .set('Cache-Control', 'public, max-age=3600')
      .send(pem.endsWith('\n') ? pem : `${pem}\n`);
  }
}
