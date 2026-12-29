import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, HttpError } from '#/client/lib/http';
import { p1Fixtures } from '#test/support/p1Fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(
  body: unknown,
  init: { status?: number; contentType?: string } = {},
) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      'content-type': init.contentType ?? 'application/json',
    },
  });
}

describe('apiRequest', () => {
  it('parses a successful JSON body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(p1Fixtures.profile)),
    );
    await expect(apiRequest('/api/me')).resolves.toEqual(p1Fixtures.profile);
  });

  it('returns undefined for an empty 204', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    await expect(
      apiRequest('/api/me/vehicle', { method: 'DELETE', allowEmpty: true }),
    ).resolves.toBeUndefined();
  });

  it('maps Problem Details failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(p1Fixtures.problem, {
          status: 401,
          contentType: 'application/problem+json',
        }),
      ),
    );
    await expect(apiRequest('/api/me')).rejects.toMatchObject({
      name: 'HttpError',
      status: 401,
      message: 'Sign in to continue.',
      problem: p1Fixtures.problem,
    });
  });

  it('fails closed on non-JSON error payloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('gateway exploded', {
            status: 502,
            headers: { 'content-type': 'text/plain' },
          }),
      ),
    );
    try {
      await apiRequest('/api/me');
      throw new Error('expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect(error).toMatchObject({
        status: 502,
        message: 'gateway exploded',
        problem: null,
      });
    }
  });

  it('forwards AbortSignal to fetch', async () => {
    const fetchMock = vi.fn(async (_path: string, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return jsonResponse(p1Fixtures.profile);
    });
    vi.stubGlobal('fetch', fetchMock);
    const signal = AbortSignal.timeout(5_000);
    await apiRequest('/api/me', { signal });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('sends merge-patch content type for PATCH bodies', async () => {
    const fetchMock = vi.fn(async (_path: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('content-type')).toBe('application/merge-patch+json');
      return jsonResponse(p1Fixtures.profile);
    });
    vi.stubGlobal('fetch', fetchMock);
    await apiRequest('/api/me', {
      method: 'PATCH',
      body: { firstName: 'Ada' },
    });
  });
});
