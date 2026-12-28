export const PRIVATE_NO_STORE = 'private, no-store';

const STATIC_FILE_EXTENSION =
  /\.(?:avif|css|gif|ico|jpeg|jpg|js|json|map|mjs|png|svg|txt|webp|woff2?)$/i;

export function isFingerprintedOrPublicAsset(pathname: string): boolean {
  if (pathname.startsWith('/assets/')) return true;
  if (pathname.startsWith('/.well-known/')) return true;
  return STATIC_FILE_EXTENSION.test(pathname);
}

export function shouldSendPrivateNoStore(request: Request, response: Response) {
  // HTML error pages can be returned for asset-looking paths. Their nonces
  // must stay private even when the URL ends in a static file extension.
  if (response.headers.get('content-type')?.includes('text/html')) return true;
  const pathname = new URL(request.url).pathname;
  if (isFingerprintedOrPublicAsset(pathname)) return false;
  return pathname.startsWith('/api/') || pathname === '/health';
}

export function withPrivateNoStore(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', PRIVATE_NO_STORE);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
