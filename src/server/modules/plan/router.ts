import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { env } from '#/lib/env';
import {
  retrieveAddressViaMapbox,
  reverseGeocodeViaMapbox,
} from '#/server/capabilities/addresses/adapters/mapbox/retrieve';
import { suggestAddressesViaMapbox } from '#/server/capabilities/addresses/adapters/mapbox/suggest';
import { resolveEnergyProfile } from '#/server/capabilities/vehicles/domain/resolveEnergyProfile';
import { getVehicle } from '#/server/capabilities/vehicles/store';
import { liveBatteryPercentForPlanContext } from '#/server/modules/plan/liveBatteryForContext';
import { logPlan } from '#/server/platform/planLog';
import { protectedProcedure, router } from '#/server/platform/trpc/procedures';
import {
  addressRetrieveSchema,
  addressReverseGeocodeSchema,
  addressSuggestSchema,
  type PlanAddress,
  type PlanContextResponse,
  planRequestSchema,
} from '#/shared/plan/contracts';
import { getPlanActivityCatalog } from '#/shared/plan/helpers';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';
import { planRunStream } from './planRunStream';
import { cancelPlanRun } from './runCancellation';
import { reservePlanRun } from './runStore';

const planRunInput = z.object({ runId: z.uuid() });

function requirePlannerEnabled() {
  if (!env.PLANNER_ENABLED) {
    throw new TRPCError({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Trip planning is temporarily unavailable.',
    });
  }
}

function handlePlannerError(
  error: unknown,
  stage: 'reserve' | 'cancel',
  runId?: string,
): never {
  logPlan(stage, 'failed', {
    runId,
    error,
    reason: error instanceof TRPCError ? error.code : 'database',
  });
  if (error instanceof TRPCError) throw error;
  throw new TRPCError({
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Trip planning is temporarily unavailable. Try again.',
  });
}

export const planRouter = router({
  /**
   * Bootstrap payload for the plan form. Resolves the **Driver**'s saved
   * **Vehicle Energy Profile** server-side so the form can default every
   * vehicle field without a second round trip. `vehicleProfile` is `null`
   * only when the user somehow lands on `/plan` without a `vehicles` row
   * — the route's `beforeLoad` gate normally redirects them to onboarding
   * first.
   */
  context: protectedProcedure.query(
    async ({
      ctx,
    }): Promise<PlanContextResponse<VehicleEnergyProfile | null>> => {
      const vehicle = await getVehicle(ctx.db, ctx.userId);
      const profile = vehicle ? resolveEnergyProfile(vehicle) : null;
      const liveBatteryPercent = await liveBatteryPercentForPlanContext({
        ctx,
        vehicle,
      });

      return {
        activities: getPlanActivityCatalog(),
        vehicleProfile: profile,
        liveBatteryPercent,
      };
    },
  ),

  suggestAddresses: protectedProcedure
    .input(addressSuggestSchema)
    .query(async ({ input, signal }) => {
      if (input.query.trim().length < 2) return [];
      const suggestions = await suggestAddressesViaMapbox({
        query: input.query,
        sessionToken: input.sessionToken,
        proximity: input.proximity,
        signal: signal ?? undefined,
      });
      return suggestions;
    }),

  retrieveAddress: protectedProcedure
    .input(addressRetrieveSchema)
    .query(async ({ input, signal }): Promise<PlanAddress | null> => {
      const resolved = await retrieveAddressViaMapbox({
        providerId: input.providerId,
        sessionToken: input.sessionToken,
        signal: signal ?? undefined,
      });
      return resolved;
    }),

  reverseGeocode: protectedProcedure
    .input(addressReverseGeocodeSchema)
    .query(async ({ input, signal }): Promise<PlanAddress | null> => {
      const resolved = await reverseGeocodeViaMapbox({
        coordinate: input.coordinate,
        signal: signal ?? undefined,
      });
      return resolved;
    }),

  start: protectedProcedure
    .input(planRequestSchema)
    .mutation(({ ctx, input }) => {
      requirePlannerEnabled();
      return reservePlanRun(
        ctx.db,
        ctx.userId,
        input,
        env.PLANNER_DAILY_START_LIMIT,
      )
        .then((reservation) => {
          logPlan('reserve', 'completed', { runId: reservation.runId });
          return reservation;
        })
        .catch((error) => handlePlannerError(error, 'reserve'));
    }),

  stream: protectedProcedure
    .input(planRunInput)
    .subscription(({ ctx, input, signal }) => {
      requirePlannerEnabled();
      return planRunStream(ctx.db, { ...input, userId: ctx.userId }, signal);
    }),

  cancel: protectedProcedure
    .input(planRunInput)
    .mutation(({ ctx, input, signal }) => {
      return cancelPlanRun(ctx.db, { ...input, userId: ctx.userId }, signal)
        .then(() => logPlan('cancel', 'completed', { runId: input.runId }))
        .catch((error) => handlePlannerError(error, 'cancel', input.runId));
    }),
});
