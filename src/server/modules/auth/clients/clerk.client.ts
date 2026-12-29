import { clerkClient } from '@clerk/express';
import { Injectable } from '@nestjs/common';
import { clerkFirstName } from '../helpers/clerk-first-name';

/** Nest/Express Clerk Backend API helpers. */

export class ClerkProfileError extends Error {
  constructor() {
    super('Could not access your profile.');
    this.name = 'ClerkProfileError';
  }
}

@Injectable()
export class ClerkClient {
  /**
   * Primary email used only when the driver has no Clerk row yet.
   * Missing Clerk data returns null rather than failing the request.
   */
  async primaryEmail(clerkUserId: string): Promise<string | null> {
    try {
      const user = await clerkClient.users.getUser(clerkUserId);
      const primaryId = user.primaryEmailAddressId;
      if (primaryId) {
        const match = user.emailAddresses.find(
          (email) => email.id === primaryId,
        );
        if (match) return match.emailAddress;
      }
      return user.emailAddresses[0]?.emailAddress ?? null;
    } catch {
      return null;
    }
  }

  async firstName(clerkUserId: string): Promise<string | null> {
    const user = await readClerkUser(clerkUserId);
    return clerkFirstName(user);
  }

  async setFirstName(clerkUserId: string, firstName: string): Promise<void> {
    try {
      await clerkClient.users.updateUser(clerkUserId, { firstName });
    } catch {
      throw new ClerkProfileError();
    }
  }
}

async function readClerkUser(clerkUserId: string) {
  try {
    return await clerkClient.users.getUser(clerkUserId);
  } catch {
    throw new ClerkProfileError();
  }
}
