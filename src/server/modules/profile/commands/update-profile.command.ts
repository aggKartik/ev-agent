import { Injectable } from '@nestjs/common';
import { ClerkClient } from '#/server/modules/auth/clients/clerk.client';
import { HasVehicleQuery } from '#/server/modules/vehicles/queries/has-vehicle.query';
import type { ProfileView } from '../queries/get-profile.query';

@Injectable()
export class UpdateProfileCommand {
  constructor(
    private readonly clerk: ClerkClient,
    private readonly hasVehicle: HasVehicleQuery,
  ) {}

  async execute({
    clerkUserId,
    userId,
    firstName,
  }: {
    clerkUserId: string;
    userId: number;
    firstName: string;
  }): Promise<ProfileView> {
    const onboarded = await this.hasVehicle.execute({ userId });
    await this.clerk.setFirstName(clerkUserId, firstName);
    return { firstName, onboarded };
  }
}
