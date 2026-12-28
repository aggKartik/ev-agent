// Applied by Nitro, including responses that bypass the TanStack router.
export const browserSecurityHeaders = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
};

// Clerk's origin is fixed by the production instance, never by a request header.
const clerk = 'https://clerk.ev-agent.com';
const turnstile = 'https://challenges.cloudflare.com';
const protect = 'https://*.protect.clerk.com';

export function contentSecurityPolicy(nonce: string) {
  return [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    `form-action 'self' ${clerk}`,
    `script-src 'self' 'nonce-${nonce}' ${clerk} ${turnstile} ${protect}`,
    // Clerk injects runtime styles and Leaflet positions map elements inline.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://img.clerk.com https://*.basemaps.cartocdn.com",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    `frame-src 'self' ${turnstile} ${protect}`,
    `connect-src 'self' ${clerk} ${protect}:* https://clerk-telemetry.com https://*.clerk-telemetry.com`,
  ].join('; ');
}
