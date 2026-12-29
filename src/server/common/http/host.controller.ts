import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Kysely } from 'kysely';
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
}
