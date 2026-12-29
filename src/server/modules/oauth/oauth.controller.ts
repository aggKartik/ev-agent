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
import { invalidate as invalidateTeslaFleetCache } from '#/server/integrations/tesla/fleet/cache';
import {
  completeAuthorizationCallback,
  connectAuthorization,
} from '#/server/oauth/authorization';
import { OAuthError } from '#/server/oauth/errors';
import {
  expressToFetchRequest,
  sendFetchRedirect,
} from '#/server/oauth/expressRedirect';
import { listProviders, tryGetProviderBySlug } from '#/server/oauth/registry';
import { deleteLinkedAccount, getLinkedStatus } from '#/server/oauth/store';
import type { OAuthProvider } from '#/server/oauth/types';
import {
  CurrentDriver,
  type Driver,
  Public,
} from '#/server/platform/http/driver';
import { ApiError } from '#/server/platform/http/problem';

function requireProvider(slug: string): OAuthProvider {
  const provider = tryGetProviderBySlug(slug);
  if (!provider) {
    throw new ApiError(404, 'NOT_FOUND', `Unknown OAuth provider "${slug}".`);
  }
  return provider;
}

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
  @Public()
  @Get('oauth/providers')
  providers() {
    return listProviders().map(({ slug, label, description }) => ({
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
    const provider = requireProvider(providerSlug);
    return connectionBody(
      await getLinkedStatus(driver.db, provider, driver.userId),
    );
  }

  @Delete('me/connections/:provider')
  @HttpCode(204)
  async disconnect(
    @CurrentDriver() driver: Driver,
    @Param('provider') providerSlug: string,
  ) {
    const provider = requireProvider(providerSlug);
    await deleteLinkedAccount(driver.db, provider.slug, driver.userId);
    if (provider.slug === 'tesla') {
      invalidateTeslaFleetCache(driver.userId);
    }
  }

  @Get('oauth/:provider/connect')
  connect(
    @CurrentDriver() driver: Driver,
    @Param('provider') providerSlug: string,
    @Res() response: ExpressResponse,
  ) {
    const provider = requireProvider(providerSlug);
    try {
      sendFetchRedirect(
        response,
        connectAuthorization(provider, driver.clerkUserId),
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
    const provider = requireProvider(providerSlug);
    sendFetchRedirect(
      response,
      await completeAuthorizationCallback(
        provider,
        expressToFetchRequest(request),
        driver,
      ),
    );
  }
}
