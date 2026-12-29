import { Body, Controller, Get, Header, Patch } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentDriver, type Driver } from '#/server/common/http/driver';
import { ZodPipe } from '#/server/common/pipes/validation';
import { profilePatchSchema } from '#/shared/http/contracts';
import { UpdateProfileCommand } from './commands/update-profile.command';
import { profileFailure } from './helpers/profile-failure';
import { GetProfileQuery } from './queries/get-profile.query';

@Controller('api/me')
export class ProfileController {
  constructor(
    private readonly getProfile: GetProfileQuery,
    private readonly updateProfile: UpdateProfileCommand,
  ) {}

  @Get()
  @Header('Accept-Patch', 'application/merge-patch+json')
  async profile(@CurrentDriver() driver: Driver) {
    return this.getProfile
      .execute({
        clerkUserId: driver.clerkUserId,
        userId: driver.userId,
      })
      .catch(profileFailure);
  }

  @Patch()
  async update(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(profilePatchSchema))
    input: z.infer<typeof profilePatchSchema>,
  ) {
    return this.updateProfile
      .execute({
        clerkUserId: driver.clerkUserId,
        userId: driver.userId,
        firstName: input.firstName,
      })
      .catch(profileFailure);
  }
}
