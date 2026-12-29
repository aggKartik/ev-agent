import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OAuthModule } from '../oauth/oauth.module';
import { ProfileModule } from '../profile/profile.module';

/**
 * Compatibility module that composes auth, profile, and OAuth while later
 * PRs still import identity as one unit.
 */
@Module({
  imports: [AuthModule, ProfileModule, OAuthModule],
  exports: [AuthModule],
})
export class IdentityModule {}
