import { protectedProcedure, router } from '#/server/platform/trpc/procedures';
import {
  getTeslaCurrentLocation,
  getTeslaVehiclePrefill,
  listTeslaVehicles,
  refreshTeslaVehicles,
} from './fleetProcedures';
import { rethrowTeslaErrorAsTrpc } from './mapTeslaError';
import { getSendItineraryCapability } from './sendItinerary/capability';
import { sendItineraryInputSchema } from './sendItinerary/contracts';
import { sendItineraryToTesla } from './sendItinerary/service';

async function withTeslaTrpcErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    rethrowTeslaErrorAsTrpc(error);
  }
}

export const teslaRouter = router({
  vehicles: protectedProcedure.query(({ ctx }) =>
    withTeslaTrpcErrors(() => listTeslaVehicles(ctx)),
  ),

  refresh: protectedProcedure.mutation(({ ctx }) =>
    withTeslaTrpcErrors(() => refreshTeslaVehicles(ctx)),
  ),

  currentLocation: protectedProcedure.query(({ ctx }) =>
    withTeslaTrpcErrors(() => getTeslaCurrentLocation(ctx)),
  ),

  vehiclePrefill: protectedProcedure.query(({ ctx }) =>
    withTeslaTrpcErrors(() => getTeslaVehiclePrefill(ctx)),
  ),

  sendItineraryCapability: protectedProcedure.query(() =>
    getSendItineraryCapability(),
  ),

  sendItinerary: protectedProcedure
    .input(sendItineraryInputSchema)
    .mutation(({ ctx, input }) =>
      withTeslaTrpcErrors(() => sendItineraryToTesla(ctx, input)),
    ),
});
