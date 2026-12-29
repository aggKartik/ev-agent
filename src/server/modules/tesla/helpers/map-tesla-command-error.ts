import type { OAuthError } from '#/server/modules/oauth/errors';
import { TeslaAccessError } from '../tesla-access.error';

const PARTNER_PRECONDITION_MESSAGE =
  'Tesla Fleet partner is not registered for this domain, or the public key URL is not reachable. Set TESLA_FLEET_PUBLIC_KEY_PEM, verify it is served at /.well-known/appspecific/com.tesla.3p.public-key.pem on the same host as OAUTH_BASE_URL, then run npm run tesla:register-partner.';

const COMMAND_PRECONDITION_CODES = new Set([
  'missing_command_proxy',
  'missing_key',
  'virtual_key_missing',
  'virtual_key_not_installed',
  'vehicle_cmds_scope_missing',
  'insufficient_scope',
  'unauthorized',
  'forbidden',
  'http_401',
  'http_403',
]);

function isCommandPreconditionCode(code: string): boolean {
  return COMMAND_PRECONDITION_CODES.has(code);
}

export function mapTeslaCommandError(err: OAuthError): TeslaAccessError {
  const code = err.code.toLowerCase();
  if (code === 'http_412') {
    return new TeslaAccessError(
      'precondition_required',
      PARTNER_PRECONDITION_MESSAGE,
      { cause: err },
    );
  }
  if (isCommandPreconditionCode(code)) {
    return new TeslaAccessError('precondition_failed', err.message, {
      cause: err,
    });
  }
  return new TeslaAccessError('bad_gateway', err.message, { cause: err });
}
