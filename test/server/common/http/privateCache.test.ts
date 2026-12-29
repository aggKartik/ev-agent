import { describe, expect, it } from 'vitest';
import {
  isFingerprintedOrPublicAsset,
  PRIVATE_NO_STORE,
  shouldSendPrivateNoStore,
  withPrivateNoStore,
} from '#/server/common/http/privateCache';

describe('private cache headers', () => {
  it('leaves fingerprinted assets and the Tesla public key cacheable', () => {
    expect(isFingerprintedOrPublicAsset('/assets/main-BaGWs5BP.js')).toBe(true);
    expect(
      isFingerprintedOrPublicAsset(
        '/.well-known/appspecific/com.tesla.3p.public-key.pem',
      ),
    ).toBe(true);
    expect(isFingerprintedOrPublicAsset('/dashboard')).toBe(false);
  });

  it('marks HTML and API responses private and uncached', () => {
    const html = new Response('<html></html>', {
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
    expect(
      shouldSendPrivateNoStore(
        new Request('https://ev.example/dashboard'),
        html,
      ),
    ).toBe(true);

    const api = new Response('{}', {
      headers: { 'content-type': 'application/json' },
    });
    expect(
      shouldSendPrivateNoStore(
        new Request('https://ev.example/api/trpc/plan.stream'),
        api,
      ),
    ).toBe(true);

    const health = new Response('{"ok":true}', {
      headers: { 'content-type': 'application/json' },
    });
    expect(
      shouldSendPrivateNoStore(
        new Request('https://ev.example/health'),
        health,
      ),
    ).toBe(true);
  });

  it('keeps HTML with a per-request nonce private on asset-like paths', () => {
    const response = new Response('Not found', {
      status: 404,
      headers: { 'content-type': 'text/html' },
    });
    expect(
      shouldSendPrivateNoStore(
        new Request('https://ev.example/missing.js'),
        response,
      ),
    ).toBe(true);
  });

  it('does not rewrite static asset cache headers', () => {
    const asset = new Response('console.log(1)', {
      headers: {
        'content-type': 'application/javascript',
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
    expect(
      shouldSendPrivateNoStore(
        new Request('https://ev.example/assets/main-BaGWs5BP.js'),
        asset,
      ),
    ).toBe(false);
  });

  it('sets Cache-Control on a cloned response', async () => {
    const original = new Response('stream', {
      status: 200,
      headers: { 'content-type': 'text/plain' },
    });
    const cached = withPrivateNoStore(original);
    expect(cached.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE);
    expect(await cached.text()).toBe('stream');
  });
});
