import { apiRequest, HttpError, throwIfNotOk } from '#/client/lib/http';
import { readPlanStreamEvents } from '#/client/lib/ndjson';
import type { AddressSuggestion } from '#/shared/http/addresses';
import {
  cancelRunSchema,
  connectionSchema,
  type PlanRun,
  planRunSchema,
  profileSchema,
} from '#/shared/http/contracts';
import type { SendItineraryResult } from '#/shared/http/navigation';
import type {
  Coordinate,
  PlanAddress,
  PlanContextResponse,
  PlanRequest,
  PlanStreamEvent,
} from '#/shared/plan/contracts';
import type {
  TeslaCurrentLocation,
  TeslaFleetSnapshot,
  TeslaNavigationCapability,
  TeslaVehicleSuggestion,
} from '#/shared/tesla/client';
import type { VehicleEnergyProfile } from '#/shared/vehicles/contracts';

/**
 * Candidate REST paths under `/api`. P1 froze profile, connection, patch,
 * lookup, cancel, and plan-run schemas. Vehicle, fleet, Tesla, planning,
 * and plan-run paths match the Nest modules published on this stack.
 */
const apiPaths = {
  me: '/api/me',
  vehicle: '/api/me/vehicle',
  vehicleSelection: '/api/me/vehicle-selection',
  providers: '/api/oauth/providers',
  connection: (provider: string) => `/api/me/connections/${provider}`,
  teslaVehicles: (fresh = false) =>
    fresh ? '/api/me/tesla/vehicles?fresh=true' : '/api/me/tesla/vehicles',
  teslaLocation: '/api/me/tesla/vehicle-location',
  teslaSuggestion: '/api/me/tesla/vehicle-suggestion',
  teslaNavigationCapabilities: '/api/me/tesla/navigation-capabilities',
  teslaNavigationRequests: '/api/me/tesla/navigation-requests',
  planningContext: '/api/planning-context',
  addressSuggestions: '/api/address-suggestions',
  addressLookups: '/api/address-lookups',
  planRuns: '/api/plan-runs',
  planRun: (runId: string) => `/api/plan-runs/${runId}`,
  planRunExecution: (runId: string) => `/api/plan-runs/${runId}/execution`,
} as const;

export type Profile = {
  firstName: string | null;
  onboarded: boolean;
};

export type VehicleRead = {
  vehicle: {
    teslaVehicleId?: string | null;
    vin?: string | null;
    model?: string | null;
    year?: string | null;
  } | null;
  profile: VehicleEnergyProfile | null;
};

export type OAuthProviderSummary = {
  slug: string;
  label: string;
  description: string;
};

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  return schema.parse(value);
}

export async function getMe(signal?: AbortSignal): Promise<Profile> {
  return parse(profileSchema, await apiRequest(apiPaths.me, { signal }));
}

export async function patchMe(
  firstName: string,
  signal?: AbortSignal,
): Promise<Profile> {
  return parse(
    profileSchema,
    await apiRequest(apiPaths.me, {
      method: 'PATCH',
      body: { firstName },
      signal,
    }),
  );
}

export async function getVehicle(signal?: AbortSignal): Promise<VehicleRead> {
  try {
    return await apiRequest<VehicleRead>(apiPaths.vehicle, { signal });
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) {
      return { vehicle: null, profile: null };
    }
    throw error;
  }
}

export async function putVehicleSelection(
  teslaVehicleId: string,
  signal?: AbortSignal,
): Promise<VehicleRead> {
  return apiRequest<VehicleRead>(apiPaths.vehicleSelection, {
    method: 'PUT',
    body: { teslaVehicleId },
    signal,
  });
}

export async function patchVehicle(
  body: {
    overrides?: Record<string, unknown>;
    preferences?: Record<string, unknown>;
  },
  signal?: AbortSignal,
): Promise<VehicleRead> {
  return apiRequest<VehicleRead>(apiPaths.vehicle, {
    method: 'PATCH',
    body,
    signal,
  });
}

export async function listOAuthProviders(
  signal?: AbortSignal,
): Promise<OAuthProviderSummary[]> {
  return apiRequest<OAuthProviderSummary[]>(apiPaths.providers, { signal });
}

export async function getConnection(
  provider: string,
  signal?: AbortSignal,
): Promise<{
  linked: boolean;
  scope: string | null;
  expiresAt: string | null;
}> {
  return parse(
    connectionSchema,
    await apiRequest(apiPaths.connection(provider), { signal }),
  );
}

function asFleetSnapshot(value: unknown): TeslaFleetSnapshot {
  if (Array.isArray(value)) {
    return {
      vehicles: value as TeslaFleetSnapshot['vehicles'],
      refreshedAt: new Date().toISOString(),
    };
  }
  const snapshot = value as TeslaFleetSnapshot;
  return {
    vehicles: snapshot.vehicles ?? [],
    refreshedAt: snapshot.refreshedAt ?? new Date().toISOString(),
  };
}

export async function getTeslaFleet(
  options: { fresh?: boolean; signal?: AbortSignal } = {},
): Promise<TeslaFleetSnapshot> {
  return asFleetSnapshot(
    await apiRequest(apiPaths.teslaVehicles(options.fresh === true), {
      signal: options.signal,
    }),
  );
}

export async function getTeslaLocation(
  signal?: AbortSignal,
): Promise<TeslaCurrentLocation> {
  return apiRequest<TeslaCurrentLocation>(apiPaths.teslaLocation, { signal });
}

export async function getTeslaSuggestion(
  signal?: AbortSignal,
): Promise<TeslaVehicleSuggestion> {
  return apiRequest<TeslaVehicleSuggestion>(apiPaths.teslaSuggestion, {
    signal,
  });
}

export async function getTeslaNavigationCapability(
  signal?: AbortSignal,
): Promise<TeslaNavigationCapability> {
  return apiRequest<TeslaNavigationCapability>(
    apiPaths.teslaNavigationCapabilities,
    { signal },
  );
}

export async function requestTeslaNavigation(
  body: { result: unknown; vehicleId?: string },
  signal?: AbortSignal,
): Promise<SendItineraryResult> {
  return apiRequest<SendItineraryResult>(apiPaths.teslaNavigationRequests, {
    method: 'POST',
    body,
    signal,
  });
}

export async function getPlanningContext(
  signal?: AbortSignal,
): Promise<PlanContextResponse<VehicleEnergyProfile | null>> {
  return apiRequest(apiPaths.planningContext, { signal });
}

export async function suggestAddresses(
  body: {
    query: string;
    sessionToken: string;
    proximity?: Coordinate;
  },
  signal?: AbortSignal,
): Promise<AddressSuggestion[]> {
  return apiRequest<AddressSuggestion[]>(apiPaths.addressSuggestions, {
    method: 'POST',
    body,
    signal,
  });
}

export async function lookupAddress(
  body:
    | { providerId: string; sessionToken: string }
    | { coordinate: Coordinate },
  signal?: AbortSignal,
): Promise<PlanAddress | null> {
  return apiRequest<PlanAddress | null>(apiPaths.addressLookups, {
    method: 'POST',
    body,
    signal,
  });
}

export async function reservePlanRun(
  request: PlanRequest,
  signal?: AbortSignal,
): Promise<PlanRun> {
  const response = await fetch(apiPaths.planRuns, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json, application/problem+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
    signal,
  });
  if (response.status !== 201) {
    await throwIfNotOk(response);
    throw new HttpError({
      status: response.status,
      message: 'Plan reservation must return 201.',
    });
  }
  return parse(planRunSchema, await response.json());
}

export async function getPlanRun(
  runId: string,
  signal?: AbortSignal,
): Promise<PlanRun> {
  return parse(
    planRunSchema,
    await apiRequest(apiPaths.planRun(runId), { signal }),
  );
}

export async function cancelPlanRunRequest(
  runId: string,
  signal?: AbortSignal,
): Promise<PlanRun | null> {
  const body = cancelRunSchema.parse({ status: 'canceled' });
  const response = await fetch(apiPaths.planRun(runId), {
    method: 'PATCH',
    credentials: 'include',
    headers: {
      Accept: 'application/json, application/problem+json',
      'Content-Type': 'application/merge-patch+json',
    },
    body: JSON.stringify(body),
    signal,
  });
  if (response.status === 204) return null;
  await throwIfNotOk(response);
  return parse(planRunSchema, await response.json());
}

export async function executePlanRun(
  runId: string,
  onEvent: (event: PlanStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(apiPaths.planRunExecution(runId), {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept:
        'application/x-ndjson, application/ndjson, application/problem+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
    signal,
  });
  await throwIfNotOk(response);
  for await (const event of readPlanStreamEvents(response.body, signal)) {
    onEvent(event);
  }
}

export { HttpError };
