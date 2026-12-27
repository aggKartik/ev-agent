// This file replaces streamProgress.ts only in a temporary proof upload.
import { setTimeout as delay } from 'node:timers/promises';
import type { ProgressEmitter } from '#/server/modules/plan/streamProgressEvents';
import type { PlanRequest, PlanResult } from '#/shared/plan/contracts';

function itinerary(request: PlanRequest): PlanResult {
  const stops = [request.from, request.to].map((address, index) => ({
    id: String(index),
    kind: index === 0 ? ('start' as const) : ('end' as const),
    name: address.full,
    shortName: address.full,
    iconKey: 'pin',
    coordinate: address.coordinate,
    driveMinutes: index * 30,
    miles: index * 10,
    dwellMinutes: 0,
    arrivalTime: index ? '12:30' : '12:00',
  }));
  return {
    id: 'proof-trip',
    request,
    geometry: stops.map((s) => s.coordinate),
    stops,
    phases: [],
    totals: {
      miles: 10,
      driveMinutes: 30,
      dwellMinutes: 0,
      chargeStops: 0,
      activityStops: 0,
      arrivalTime: '12:30',
    },
  };
}

export async function runPlanAgentWithProgress({
  request,
  signal,
  emitProgress,
}: { request: PlanRequest; signal: AbortSignal } & Pick<
  ProgressEmitter,
  'emitProgress' | 'emitAgentEvent'
>) {
  const started = Date.now();
  try {
    if (request.to.full === 'Proof Error') throw new Error('Simulated failure');
    for (const [seconds, percent] of [
      [1, 20],
      [30, 45],
      [61, 65],
      [84, 80],
    ]) {
      await delay(seconds * 1000 - (Date.now() - started), undefined, {
        signal,
      });
      emitProgress(percent, `Proof at ${seconds}s`, 'Synthetic route');
    }
    await delay(request.to.full === 'Proof Timeout' ? 15000 : 500, undefined, {
      signal,
    });
    return itinerary(request);
  } finally {
    console.info('Proof upstream stopped', {
      aborted: signal.aborted,
      elapsedMs: Date.now() - started,
    });
  }
}
