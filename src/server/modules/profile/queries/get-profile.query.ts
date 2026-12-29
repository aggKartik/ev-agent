import { Injectable } from '@nestjs/common';
import { ClerkClient } from '#/server/modules/auth/clients/clerk.client';
import { HasVehicleQuery } from '#/server/modules/vehicles/queries/has-vehicle.query';

export type ProfileView = {
  firstName: string | null;
  onboarded: boolean;
};

@Injectable()
export class GetProfileQuery {
  constructor(
    private readonly clerk: ClerkClient,
    private readonly hasVehicle: HasVehicleQuery,
  ) {}

  async execute({
    clerkUserId,
    userId,
  }: {
    clerkUserId: string;
    userId: number;
  }): Promise<ProfileView> {
    const [firstName, onboarded] = await Promise.all([
      this.clerk.firstName(clerkUserId),
      this.hasVehicle.execute({ userId }),
    ]);
    return { firstName, onboarded };
  }
}
