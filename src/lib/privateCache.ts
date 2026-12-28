export const PRIVATE_NO_STORE = 'private, no-store';

const STATIC_FILE_EXTENSION =
  /\.(?:avif|css|gif|ico|jpeg|jpg|js|json|map|mjs|png|svg|txt|webp|woff2?)$/i;

export function isFingerprintedOrPublicAsset(pathname: string): boolean {
  if (pathname.startsWith('/assets/')) return true;
  if (pathname.startsWith('/.well-known/')) return true;
  return STATIC_FILE_EXTENSION.test(pathname);
}

export function shouldSendPrivateNoStore(request: Request, response: Response) {
  const pathname = new URL(request.url).pathname;
  if (isFingerprintedOrPublicAsset(pathname)) return false;
  if (pathname.startsWith('/api/')) return true;
  if (pathname === '/health') return true;
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.includes('text/html');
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
