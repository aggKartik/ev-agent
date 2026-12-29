import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { env } from '#/server/common/config/env';
import { Public } from '#/server/common/http/driver';

@Controller()
export class TeslaPublicKeyController {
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
