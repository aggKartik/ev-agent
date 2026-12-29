import { NotLinkedError, OAuthError } from '#/server/modules/oauth/errors';
import { TeslaAccessError } from '../tesla-access.error';

const PARTNER_PRECONDITION_MESSAGE =
  'Tesla Fleet partner is not registered for this domain, or the public key URL is not reachable. Set TESLA_FLEET_PUBLIC_KEY_PEM, verify it is served at /.well-known/appspecific/com.tesla.3p.public-key.pem on the same host as OAUTH_BASE_URL, then run npm run tesla:register-partner.';

export function mapFleetLoadError(error: unknown): never {
  if (error instanceof NotLinkedError) {
    throw new TeslaAccessError(
      'precondition_failed',
      'Tesla account not linked.',
      { cause: error },
    );
  }
  if (error instanceof OAuthError) {
    if (error.code.toLowerCase() === 'http_412') {
      throw new TeslaAccessError(
        'precondition_required',
        PARTNER_PRECONDITION_MESSAGE,
        { cause: error },
      );
    }
    throw new TeslaAccessError('bad_gateway', error.message, { cause: error });
  }
  throw error;
}
