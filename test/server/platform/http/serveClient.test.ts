import 'reflect-metadata';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from '#/server/app.module';
import { configureHttp } from '#/server/platform/http/configure';
import { serveClientApp } from '#/server/platform/http/serveClient';

const fixtureRoot = mkdtempSync(join(tmpdir(), 'ev-agent-spa-'));
const clientDir = join(fixtureRoot, 'dist-client');

mkdirSync(clientDir);
writeFileSync(
  join(clientDir, 'index.html'),
  '<!doctype html><html><body><script src="/assets/app.js"></script><div id="root">spa-shell</div></body></html>',
);
writeFileSync(join(clientDir, 'favicon.svg'), '<svg></svg>');

async function createServer() {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = module.createNestApplication({ bodyParser: false });
  configureHttp(app);
  serveClientApp(app, clientDir);
  await app.listen(0, '127.0.0.1');
  return app;
}

let app: Awaited<ReturnType<typeof createServer>>;
let origin: string;

beforeAll(async () => {
  app = await createServer();
  origin = await app.getUrl();
});

afterAll(async () => {
  await app?.close();
  rmSync(fixtureRoot, { recursive: true, force: true });
});

async function expectSpaDocument(path: string) {
  const response = await fetch(`${origin}${path}`, {
    headers: { Accept: 'text/html' },
  });
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/html');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const csp = response.headers.get('content-security-policy');
  expect(csp).toBeTruthy();
  const nonce = csp?.match(/'nonce-([A-Za-z0-9+/=]+)'/)?.[1];
  expect(nonce).toBeTruthy();
  const html = await response.text();
  expect(html).toContain('spa-shell');
  expect(html).toContain(`<script nonce="${nonce}"`);
}

it('serves the SPA document for browser navigations', async () => {
  await expectSpaDocument('/plan');
});

it('serves /index.html through the SPA document middleware', async () => {
  await expectSpaDocument('/index.html');
});

it('keeps Nest health and unknown API paths off the SPA fallback', async () => {
  const health = await fetch(`${origin}/health`);
  expect(health.headers.get('content-type')).toContain('application/json');
  expect(health.headers.get('cache-control')).toBe('private, no-store');
  const healthBody = await health.text();
  expect(healthBody).not.toContain('spa-shell');
  const healthJson = JSON.parse(healthBody) as { ok: boolean };
  expect(healthJson).toEqual({ ok: health.status === 200 });
  expect([200, 503]).toContain(health.status);

  const missingApi = await fetch(`${origin}/api/does-not-exist`);
  expect(missingApi.status).toBe(404);
  expect(missingApi.headers.get('content-type')).toContain(
    'application/problem+json',
  );
  expect(await missingApi.text()).not.toContain('spa-shell');
});

it('returns 404 for missing static files with an extension', async () => {
  const response = await fetch(`${origin}/missing.js`);
  expect(response.status).toBe(404);
  expect(await response.text()).not.toContain('spa-shell');
});

it('serves a real static asset from the client build', async () => {
  const response = await fetch(`${origin}/favicon.svg`);
  expect(response.status).toBe(200);
  expect(await response.text()).toContain('<svg');
});

it('redirects /client.html to the welcome route', async () => {
  const response = await fetch(`${origin}/client.html`, { redirect: 'manual' });
  expect(response.status).toBe(302);
  expect(response.headers.get('location')).toBe('/');
});
