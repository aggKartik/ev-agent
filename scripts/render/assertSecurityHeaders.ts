import assert from 'node:assert/strict';

const base = `http://127.0.0.1:${process.env.PORT ?? 3011}`;

async function checkResponse(path: string, status: number) {
  const response = await fetch(base + path, { redirect: 'manual' });
  assert.equal(response.status, status, path);
  const headers = response.headers;
  assert.equal(
    headers.get('strict-transport-security'),
    'max-age=31536000',
    path,
  );
  assert.equal(headers.get('x-frame-options'), 'DENY', path);
  assert.equal(headers.get('x-content-type-options'), 'nosniff', path);
  assert.equal(
    headers.get('referrer-policy'),
    'strict-origin-when-cross-origin',
    path,
  );
  assert.match(headers.get('permissions-policy') ?? '', /camera=\(\)/, path);
  return response;
}

function checkPolicy(headers: Headers, path: string) {
  const csp = headers.get('content-security-policy');
  assert.ok(csp, `Missing CSP on ${path}`);
  assert.match(csp, /frame-ancestors 'none'/, path);
  const scripts = csp.match(/script-src [^;]+/)?.[0];
  assert.ok(scripts, `Missing script-src on ${path}`);
  assert.doesNotMatch(scripts, /'unsafe-inline'|'unsafe-eval'/, path);
  assert.ok(scripts.includes('https://clerk.ev-agent.com'), path);
  const nonce = scripts.match(/'nonce-([A-Za-z0-9+/=]+)'/)?.[1];
  assert.ok(nonce, `Missing CSP nonce for ${path}`);
  return nonce;
}

async function checkDocument(path: string, status = 200) {
  const response = await checkResponse(path, status);
  assert.equal(
    response.headers.get('cache-control'),
    'private, no-store',
    path,
  );
  const nonce = checkPolicy(response.headers, path);
  const tags = (await response.text()).match(/<script\b[^>]*>/gi);
  assert.ok(tags?.length, `No scripts found on ${path}`);
  for (const tag of tags) {
    assert.ok(
      tag.includes(` nonce="${nonce}"`),
      `Script nonce mismatch on ${path}`,
    );
  }
  return nonce;
}

const first = await checkDocument('/');
assert.notEqual(await checkDocument('/'), first, 'Reused a document nonce');
await checkDocument('/sign-in');
await checkDocument('/sign-up');
await checkResponse('/missing.js', 404);
await checkDocument('/plan');
const unauthorized = await checkResponse('/api/me', 401);
assert.match(
  unauthorized.headers.get('content-type') ?? '',
  /application\/problem\+json/,
);
await checkResponse('/health', 200);
await checkResponse('/favicon.svg', 200);
