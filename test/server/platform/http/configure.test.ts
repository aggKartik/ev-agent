import 'reflect-metadata';
import { Body, Controller, Get, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from '#/server/app.module';
import { configureHttp } from '#/server/platform/http/configure';
import { Public } from '#/server/platform/http/driver';
import { ZodPipe } from '#/server/platform/http/validation';
import { profilePatchSchema } from '#/shared/http/contracts';

@Controller('api/probe')
class ProbeController {
  @Get()
  protectedRead() {
    return 'private';
  }
  @Post()
  @Public()
  validate(@Body(new ZodPipe(profilePatchSchema)) input: unknown) {
    return input;
  }
}
async function createServer() {
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  }).compile();
  const app = module.createNestApplication({ bodyParser: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  return app;
}
let app: Awaited<ReturnType<typeof createServer>>;
let url: string;
beforeAll(async () => {
  app = await createServer();
  url = `${await app.getUrl()}/api/probe`;
});
afterAll(async () => {
  await app?.close();
});
it('requires identity by default', async () => {
  const response = await fetch(url);
  expect(response.status).toBe(401);
  expect(response.headers.get('content-type')).toContain(
    'application/problem+json',
  );
  expect(response.headers.get('cache-control')).toBe('private, no-store');
});
it('validates request bodies without leaking inputs', async () => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unknown: 'sensitive' }),
  });
  expect(response.status).toBe(422);
  expect(await response.text()).not.toContain('sensitive');
});
it('advertises controller methods on an unsupported request', async () => {
  const response = await fetch(url, { method: 'DELETE' });
  expect(response.status).toBe(405);
  expect(response.headers.get('allow')?.split(', ').sort()).toEqual([
    'GET',
    'HEAD',
    'OPTIONS',
    'POST',
  ]);
});
it('rejects an unsupported media type', async () => {
  const response = await fetch(url, { method: 'POST', body: 'text' });
  expect(response.status).toBe(415);
});
