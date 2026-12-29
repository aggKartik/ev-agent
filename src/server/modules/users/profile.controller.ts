import { Body, Controller, Get, Header, Patch } from '@nestjs/common';
import type { z } from 'zod';
import { hasVehicle } from '#/server/capabilities/vehicles/store';
import { CurrentDriver, type Driver } from '#/server/platform/http/driver';
import { ZodPipe } from '#/server/platform/http/validation';
import {
  resolveExpressClerkFirstName,
  setExpressClerkUserFirstName,
} from '#/server/users/expressClerk';
import { profileFailure } from '#/server/users/profileFailure';
import { profilePatchSchema } from '#/shared/http/contracts';

@Controller('api/me')
export class ProfileController {
  @Get()
  @Header('Accept-Patch', 'application/merge-patch+json')
  async profile(@CurrentDriver() driver: Driver) {
    const [firstName, onboarded] = await Promise.all([
      resolveExpressClerkFirstName(driver.clerkUserId).catch(profileFailure),
      hasVehicle(driver.db, driver.userId),
    ]);
    return { firstName, onboarded };
  }

  @Patch()
  async update(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(profilePatchSchema))
    input: z.infer<typeof profilePatchSchema>,
  ) {
    const onboarded = await hasVehicle(driver.db, driver.userId);
    await setExpressClerkUserFirstName(
      driver.clerkUserId,
      input.firstName,
    ).catch(profileFailure);
    return { firstName: input.firstName, onboarded };
  }
}
