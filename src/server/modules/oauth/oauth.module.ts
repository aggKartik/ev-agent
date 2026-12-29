import { Module } from '@nestjs/common';
import { registerAllProviders } from '#/server/integrations';
import { AuthModule } from '../auth/auth.module';
import { CompleteAuthorizationCommand } from './commands/complete-authorization.command';
import { DisconnectProviderCommand } from './commands/disconnect-provider.command';
import { StartAuthorizationCommand } from './commands/start-authorization.command';
import { OAuthController } from './oauth.controller';
import { OAuthProviderRegistry } from './oauth-provider.registry';
import { OAuthTokenService } from './oauth-token.service';
import { GetConnectionStatusQuery } from './queries/get-connection-status.query';
import { ListOAuthProvidersQuery } from './queries/list-oauth-providers.query';

@Module({
  imports: [AuthModule],
  controllers: [OAuthController],
  providers: [
    OAuthProviderRegistry,
    OAuthTokenService,
    ListOAuthProvidersQuery,
    GetConnectionStatusQuery,
    StartAuthorizationCommand,
    CompleteAuthorizationCommand,
    DisconnectProviderCommand,
  ],
  exports: [OAuthProviderRegistry, OAuthTokenService, GetConnectionStatusQuery],
})
export class OAuthModule {
  constructor() {
    registerAllProviders();
  }
}
