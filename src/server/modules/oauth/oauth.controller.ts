import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';
import { ApiError } from '#/server/common/errors/problem';
import {
  CurrentDriver,
  type Driver,
  Public,
} from '#/server/common/http/driver';
import { PRIVATE_NO_STORE } from '#/server/common/http/privateCache';
import { CompleteAuthorizationCommand } from './commands/complete-authorization.command';
import { DisconnectProviderCommand } from './commands/disconnect-provider.command';
import { StartAuthorizationCommand } from './commands/start-authorization.command';
import { OAuthError } from './errors';
import {
  expressToFetchRequest,
  sendFetchRedirect,
} from './helpers/express-redirect';
import {
  callbackErrorReason,
  callbackErrorRedirect,
  parseCallbackParams,
  redirectToOnboarding,
} from './helpers/onboarding-redirect';
import { readStateCookie } from './helpers/state-cookie';
import { OAuthProviderRegistry } from './oauth-provider.registry';
import { GetConnectionStatusQuery } from './queries/get-connection-status.query';
import { ListOAuthProvidersQuery } from './queries/list-oauth-providers.query';
import type { OAuthProvider } from './types';

function connectionBody(status: {
  linked: boolean;
  scope: string | null;
  expiresAt: Date | null;
}) {
  return {
    linked: status.linked,
    scope: status.scope,
    expiresAt: status.expiresAt ? status.expiresAt.toISOString() : null,
  };
}

@Controller('api')
export class OAuthController {
  constructor(
    private readonly registry: OAuthProviderRegistry,
    private readonly listProviders: ListOAuthProvidersQuery,
    private readonly getConnectionStatus: GetConnectionStatusQuery,
    private readonly startAuthorization: StartAuthorizationCommand,
    private readonly completeAuthorization: CompleteAuthorizationCommand,
    private readonly disconnectProvider: DisconnectProviderCommand,
  ) {}

  private requireProvider(slug: string): OAuthProvider {
    const provider = this.registry.tryGetBySlug(slug);
    if (!provider) {
      throw new ApiError(404, 'NOT_FOUND', `Unknown OAuth provider "${slug}".`);
    }
    return provider;
  }

  @Public()
  @Get('oauth/providers')
  async providers() {
    const providers = await this.listProviders.execute();
    return providers.map(({ slug, label, description }) => ({
      slug,
      label,
      description,
    }));
  }

  @Get('me/connections/:provider')
  async status(
    @CurrentDriver() driver: Driver,
    @Param('provider') providerSlug: string,
  ) {
    const provider = this.requireProvider(providerSlug);
    return connectionBody(
      await this.getConnectionStatus.execute({
        provider,
        userId: driver.userId,
      }),
    );
  }

  @Delete('me/connections/:provider')
  @HttpCode(204)
  async disconnect(
    @CurrentDriver() driver: Driver,
    @Param('provider') providerSlug: string,
  ) {
    const provider = this.requireProvider(providerSlug);
    await this.disconnectProvider.execute({
      providerSlug: provider.slug,
      userId: driver.userId,
    });
  }

  @Get('oauth/:provider/connect')
  async connect(
    @CurrentDriver() driver: Driver,
    @Param('provider') providerSlug: string,
    @Res() response: ExpressResponse,
  ) {
    const provider = this.requireProvider(providerSlug);
    try {
      const { redirectUrl, setCookie } = await this.startAuthorization.execute({
        provider,
        clerkUserId: driver.clerkUserId,
      });
      sendFetchRedirect(
        response,
        new Response(null, {
          status: 302,
          headers: {
            Location: redirectUrl,
            'Set-Cookie': setCookie,
            'Cache-Control': PRIVATE_NO_STORE,
          },
        }),
      );
    } catch (error) {
      if (error instanceof OAuthError && error.code === 'missing_config') {
        throw new ApiError(503, 'OAUTH_UNAVAILABLE', 'Connection unavailable.');
      }
      throw error;
    }
  }

  @Get('oauth/:provider/callback')
  async callback(
    @CurrentDriver() driver: Driver,
    @Param('provider') providerSlug: string,
    @Req() request: ExpressRequest,
    @Res() response: ExpressResponse,
  ) {
    const provider = this.requireProvider(providerSlug);
    const fetchRequest = expressToFetchRequest(request);
    const params = parseCallbackParams(fetchRequest);
    if (!params.ok) {
      sendFetchRedirect(
        response,
        callbackErrorRedirect(provider.slug, params.reason),
      );
      return;
    }

    try {
      const cookieHeader = request.headers.cookie;
      const stored = readStateCookie(
        Array.isArray(cookieHeader)
          ? cookieHeader.join('; ')
          : (cookieHeader ?? null),
        provider.slug,
      );
      await this.completeAuthorization.execute({
        provider,
        clerkUserId: driver.clerkUserId,
        userId: driver.userId,
        code: params.code,
        state: params.state,
        codeVerifier: stored.codeVerifier,
        cookieState: stored.state,
        cookieClerkUserId: stored.clerkUserId,
      });
    } catch (err) {
      const reason = callbackErrorReason(err);
      if (reason) {
        sendFetchRedirect(
          response,
          callbackErrorRedirect(provider.slug, reason),
        );
        return;
      }
      throw err;
    }

    sendFetchRedirect(
      response,
      redirectToOnboarding({ connected: provider.slug }),
    );
  }
}
