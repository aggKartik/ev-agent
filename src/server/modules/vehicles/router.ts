import { TRPCError } from '@trpc/server';
import { resolveEnergyProfile } from '#/server/capabilities/vehicles/domain/resolveEnergyProfile';
import {
  deleteVehicle,
  getVehicle,
  upsertOverrides,
} from '#/server/capabilities/vehicles/store';
import { rethrowTeslaErrorAsTrpc } from '#/server/modules/tesla/mapTeslaError';
import { VehicleSelectionError } from '#/server/modules/vehicles/selectionError';
import { selectVehicleFromTesla } from '#/server/modules/vehicles/selectVehicle';
import { protectedProcedure, router } from '#/server/platform/trpc/procedures';
import {
  completeOnboardingFromTeslaInputSchema,
  upsertOverridesInputSchema,
  type VehicleEnergyProfile,
} from '#/shared/vehicles/contracts';

function rethrowVehicleSelectionAsTrpc(error: unknown): never {
  if (error instanceof VehicleSelectionError) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: error.message,
      cause: error,
    });
  }
  rethrowTeslaErrorAsTrpc(error);
}

/**
 * The **Vehicle** persistence surface. Read returns the resolved
 * **Energy Profile** alongside the raw row so callers can both render
 * Driver-editable preferences (the row) and feed the agent (the profile).
 */
export const vehicleRouter = router({
  get: protectedProcedure.query(async ({ ctx }) => {
    const vehicle = await getVehicle(ctx.db, ctx.userId);
    const profile: VehicleEnergyProfile | null = vehicle
      ? resolveEnergyProfile(vehicle)
      : null;
    return { vehicle, profile };
  }),

  completeOnboardingFromTesla: protectedProcedure
    .input(completeOnboardingFromTeslaInputSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const selected = await selectVehicleFromTesla(
          { db: ctx.db, userId: ctx.userId },
          input.teslaVehicleId,
        );
        return {
          vehicle: selected.vehicle,
          profile: selected.profile,
        };
      } catch (error) {
        rethrowVehicleSelectionAsTrpc(error);
      }
    }),

  upsertOverrides: protectedProcedure
    .input(upsertOverridesInputSchema)
    .mutation(async ({ ctx, input }) => {
      const vehicle = await upsertOverrides(ctx.db, ctx.userId, input);
      return {
        vehicle,
        profile: vehicle ? resolveEnergyProfile(vehicle) : null,
      };
    }),

  resetForReonboarding: protectedProcedure.mutation(async ({ ctx }) => {
    await deleteVehicle(ctx.db, ctx.userId);
    return { ok: true };
  }),
});
