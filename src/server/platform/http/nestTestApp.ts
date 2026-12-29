import type { INestApplication, Type } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { afterAll, beforeAll } from 'vitest';
import { configureHttp } from '#/server/platform/http/configure';
import type { Driver, DriverRequest } from '#/server/platform/http/driver';

export function createNestHttpTestDriver(): Driver {
  return {
    userId: 42,
    clerkUserId: 'driver-a',
    db: {} as Driver['db'],
  };
}

export async function listenGuardedNestApp(args: {
  module: Type<unknown>;
  driver: Driver;
  configureBuilder?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}) {
  let builder = Test.createTestingModule({
    imports: [args.module],
  });
  if (args.configureBuilder) builder = args.configureBuilder(builder);
  const module = await builder.compile();
  const app = module.createNestApplication({ bodyParser: false });
  configureHttp(app);
  // biome-ignore lint/correctness/useHookAtTopLevel: Nest application configuration
  app.useGlobalGuards({
    canActivate(context) {
      context.switchToHttp().getRequest<DriverRequest>().driver = args.driver;
      return true;
    },
  });
  await app.listen(0, '127.0.0.1');
  return app;
}

export function registerNestHttpServer(
  start: () => Promise<INestApplication>,
  path: string,
  assign: (server: { app: INestApplication; url: string }) => void,
) {
  let app: INestApplication | undefined;
  beforeAll(async () => {
    app = await start();
    assign({ app, url: `${await app.getUrl()}${path}` });
  });
  afterAll(async () => {
    await app?.close();
  });
}
