import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';

/**
 * Rebuild a Fetch Request from Express using only path, query, and cookies.
 * The dummy origin is never used as an OAuth redirect URI.
 */
export function expressToFetchRequest(request: ExpressRequest): Request {
  return new Request(new URL(request.originalUrl, 'http://oauth.internal'), {
    headers: { cookie: request.headers.cookie ?? '' },
  });
}

/** Copy a Fetch redirect, including every Set-Cookie, onto Express. */
export function sendFetchRedirect(
  response: ExpressResponse,
  redirect: Response,
) {
  response.status(redirect.status);
  redirect.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    response.setHeader(key, value);
  });
  for (const cookie of redirect.headers.getSetCookie()) {
    response.append('Set-Cookie', cookie);
  }
  response.end();
}
