import { Injectable } from '@nestjs/common';
import { OAuthProviderRegistry } from '../oauth-provider.registry';
import type { OAuthProvider } from '../types';

@Injectable()
export class ListOAuthProvidersQuery {
  constructor(private readonly registry: OAuthProviderRegistry) {}

  async execute(): Promise<ReadonlyArray<OAuthProvider>> {
    return this.registry.list();
  }
}
