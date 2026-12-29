import { Injectable } from '@nestjs/common';
import { resolveOAuthRedirectUri } from '../helpers/redirect-uri';
import { beginAuthorization } from '../oauth-authorization';
import type { BeginAuthorizationResult, OAuthProvider } from '../types';

/** Start OAuth: signed state, PKCE, and the state cookie. */
@Injectable()
export class StartAuthorizationCommand {
  execute({
    provider,
    clerkUserId,
  }: {
    provider: OAuthProvider;
    clerkUserId: string;
  }): BeginAuthorizationResult {
    return beginAuthorization({
      provider,
      clerkUserId,
      redirectUri: resolveOAuthRedirectUri(provider.slug),
    });
  }
}
