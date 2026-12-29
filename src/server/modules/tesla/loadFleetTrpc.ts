import { readTeslaFleetForDriver } from './fleetReader';
import { rethrowTeslaErrorAsTrpc } from './mapTeslaError';
import type { TeslaAuthedContext } from './types';

type FleetCtx = TeslaAuthedContext;

/** Fleet load mapped to {@link import('@trpc/server').TRPCError} codes for authenticated procedures. */
export async function loadTeslaFleetVehiclesProtected(
  ctx: FleetCtx,
): Promise<Awaited<ReturnType<typeof readTeslaFleetForDriver>>> {
  try {
    return await readTeslaFleetForDriver({
      db: ctx.db,
      userId: ctx.userId,
    });
  } catch (error) {
    rethrowTeslaErrorAsTrpc(error);
  }
}
