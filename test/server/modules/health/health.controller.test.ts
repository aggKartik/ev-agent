import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { Kysely } from 'kysely';
import { afterEach, describe, expect, it } from 'vitest';
import { CommonModule } from '#/server/common/common.module';
import { configureHttp } from '#/server/common/http/configure';
import { PRIVATE_NO_STORE } from '#/server/common/http/privateCache';
import { HealthModule } from '#/server/modules/health/health.module';
import { CheckHealthQuery } from '#/server/modules/health/queries/check-health.query';

describe('GET /health', () => {
  let app: import('@nestjs/common').INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function listen(check: Pick<CheckHealthQuery, 'execute'>) {
    const builder = Test.createTestingModule({
      imports: [CommonModule, HealthModule],
    });
    // biome-ignore lint/correctness/useHookAtTopLevel: Nest testing override, not a React hook
    const module = await builder
      .overrideProvider(Kysely)
      .useValue({})
      .overrideProvider(CheckHealthQuery)
      .useValue(check)
      .compile();
    app = module.createNestApplication({ bodyParser: false });
    configureHttp(app);
    await app.listen(0, '127.0.0.1');
    return app.getUrl();
  }

  it('returns 200 when the database ping succeeds', async () => {
    const url = await listen({
      execute: async () => undefined,
    });
    const response = await fetch(`${url}/health`);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('returns 503 when the database ping fails', async () => {
    const url = await listen({
      execute: async () => {
        throw new Error('connection refused');
      },
    });
    const response = await fetch(`${url}/health`);

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE);
    expect(await response.json()).toEqual({ ok: false });
  });
});
