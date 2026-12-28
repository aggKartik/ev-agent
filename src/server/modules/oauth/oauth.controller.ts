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
import { z } from 'zod';
import { callback, connect } from '#/server/oauth/authorization';
import { OAuthError } from '#/server/oauth/errors';
import { listProviders, tryGetProviderBySlug } from '#/server/oauth/registry';
import { deleteLinkedAccount, getLinkedStatus } from '#/server/oauth/store';
import type { OAuthProvider } from '#/server/oauth/types';
import {
  CurrentDriver,
  type Driver,
  Public,
} from '#/server/platform/http/driver';
import { ApiError } from '#/server/platform/http/problem';
import { ZodPipe } from '#/server/platform/http/validation';

const providerPipe = new ZodPipe(
  z.string().transform((slug, context) => {
    const provider = tryGetProviderBySlug(slug);
    if (provider) return provider;
    context.addIssue({ code: 'custom', message: 'Unknown OAuth provider.' });
    return z.NEVER;
  }),
);

function sendRedirect(response: ExpressResponse, redirect: Response) {
  response.status(redirect.status);
  for (const [key, value] of redirect.headers) {
    if (key !== 'set-cookie') response.set(key, value);
  }
  for (const cookie of redirect.headers.getSetCookie())
    response.append('Set-Cookie', cookie);
  response.end();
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
  status(
    @CurrentDriver() driver: Driver,
    @Param('provider', providerPipe) provider: OAuthProvider,
  ) {
    return getLinkedStatus(driver.db, provider, driver.userId);
  }

  @Delete('me/connections/:provider')
  @HttpCode(204)
  async disconnect(
    @CurrentDriver() driver: Driver,
    @Param('provider', providerPipe) provider: OAuthProvider,
  ) {
    await deleteLinkedAccount(driver.db, provider.slug, driver.userId);
  }

  @Get('oauth/:provider/connect')
  connect(
    @CurrentDriver() driver: Driver,
    @Param('provider', providerPipe) provider: OAuthProvider,
    @Res() response: ExpressResponse,
  ) {
    try {
      sendRedirect(response, connect(provider, driver.clerkUserId));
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
    @Param('provider', providerPipe) provider: OAuthProvider,
    @Req() request: ExpressRequest,
    @Res() response: ExpressResponse,
  ) {
    // Only the query and cookie are consumed. Never derive redirect URIs from Host.
    const incoming = new Request(
      new URL(request.originalUrl, 'http://localhost'),
      {
        headers: { cookie: request.headers.cookie ?? '' },
      },
    );
    sendRedirect(response, await callback(provider, incoming, driver));
  }
}
