import { describe, expect, it } from 'vitest';
import { healthResponse } from '#/server/common/http/health';
import { PRIVATE_NO_STORE } from '#/server/common/http/privateCache';

describe('healthResponse', () => {
  it('returns 200 when the database ping succeeds', async () => {
    const response = await healthResponse(async () => undefined);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('returns 503 when the database ping fails', async () => {
    const response = await healthResponse(async () => {
      throw new Error('connection refused');
    });

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_NO_STORE);
    expect(await response.json()).toEqual({ ok: false });
  });
});
