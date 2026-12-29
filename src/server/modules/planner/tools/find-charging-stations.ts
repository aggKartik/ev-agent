import { tool } from 'ai';
import { z } from 'zod';
import { tracePlanStage } from '#/server/common/logging/planLog';
import {
  type OpenChargeMapSearchInput,
  type OpenChargeMapStation,
  readOpenChargeMapStations,
} from '../clients/openchargemap.client';
import { emitPlanToolProgress, type PlanToolDeps } from './tool-progress';

function formatCoordinate({ lat, lng }: { lat: number; lng: number }): string {
  return `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
}

function startedMessage({
  near,
  radiusMiles,
  minPowerKw,
}: OpenChargeMapSearchInput): string {
  const power = typeof minPowerKw === 'number' ? ` (≥${minPowerKw} kW)` : '';
  return `Searching chargers near ${formatCoordinate(near)} within ${radiusMiles} mi${power}.`;
}

function completedMessage(stations: OpenChargeMapStation[]): string {
  const highPowerCount = stations.filter(
    (station) => station.powerKw >= 120,
  ).length;
  const plural = stations.length === 1 ? '' : 's';
  return `Found ${stations.length} charger candidate${plural} (${highPowerCount} DCFC-capable).`;
}

export function makeFindChargingStationsTool({ signal, emit }: PlanToolDeps) {
  return tool({
    description:
      'Find DC fast-charging stations near a coordinate. Use this to insert charging stops along the route. Returns up to 20 stations with power, stall count, network, and coordinate.',
    inputSchema: z.object({
      near: z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      }),
      radiusMiles: z.number().min(1).max(100),
      minPowerKw: z
        .number()
        .min(0)
        .max(400)
        .optional()
        .describe('Minimum per-stall kW (e.g. 150 for fast chargers).'),
    }),
    execute: async (input) => {
      signal?.throwIfAborted();
      emitPlanToolProgress(
        emit,
        'findChargingStations',
        'started',
        startedMessage(input),
      );
      try {
        const stations = await tracePlanStage(
          'openchargemap.stations',
          () => readOpenChargeMapStations(input, signal),
          signal,
        );
        signal?.throwIfAborted();
        emitPlanToolProgress(
          emit,
          'findChargingStations',
          'completed',
          completedMessage(stations),
        );
        return { stations };
      } catch {
        signal?.throwIfAborted();
        const message = 'Charging search failed.';
        emitPlanToolProgress(emit, 'findChargingStations', 'failed', message);
        throw new Error(message);
      }
    },
  });
}
