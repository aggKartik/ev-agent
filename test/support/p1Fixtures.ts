import { getPlanActivityCatalog } from '#/shared/plan/helpers';
import { makePlanResult } from '#test/support/testFactories';

/** P1-shaped fixtures for candidate client development and tests. */
export const p1Fixtures = {
  profile: { firstName: 'Ada', onboarded: true },
  profileNew: { firstName: null, onboarded: false },
  connectionLinked: {
    linked: true,
    scope: 'openid vehicle_device_data',
    expiresAt: '2026-12-29T00:00:00.000Z',
  },
  connectionUnlinked: { linked: false, scope: null, expiresAt: null },
  providers: [
    {
      slug: 'tesla',
      label: 'Tesla',
      description: 'Link Tesla for live battery, location, and navigation.',
    },
  ],
  vehicle: {
    vehicle: {
      teslaVehicleId: 'car-1',
      vin: '5YJ3E1EA0KF000001',
      model: '3',
      year: '2019',
    },
    profile: {
      identity: {
        make: 'Tesla',
        model: '3',
        year: '2019',
        vin: '5YJ3E1EA0KF000001',
        teslaVehicleId: 'car-1',
      },
      vehicleLabel: 'Tesla Model 3',
      usableRangeMiles: 280,
      batteryCapacityKWh: 75,
      consumptionWhPerMile: 260,
      connectorTypes: ['NACS'],
      preferences: {
        targetArrivalSocPercent: 20,
        postChargeSocPercent: 80,
      },
      hasCatalogMatch: true,
    },
  },
  fleet: {
    vehicles: [
      {
        id: 'car-1',
        vin: '5YJ3E1EA0KF000001',
        displayName: 'Blue 3',
        state: 'online',
        odometerMi: 12000,
        batteryLevel: 64,
        usableBatteryLevel: 62,
        chargeLimitSoc: 80,
        batteryRangeMi: 210,
        latitude: 37.77,
        longitude: -122.42,
        gpsAsOf: '2026-12-28T18:00:00.000Z',
        onboardingIdentity: {
          id: 'car-1',
          vin: '5YJ3E1EA0KF000001',
          displayName: 'Blue 3',
          make: 'Tesla' as const,
          model: '3',
          year: '2019',
        },
      },
    ],
    refreshedAt: '2026-12-28T18:00:00.000Z',
  },
  location: { lat: 37.77, lng: -122.42, asOf: '2026-12-28T18:00:00.000Z' },
  suggestion: {
    id: 'car-1',
    vin: '5YJ3E1EA0KF000001',
    displayName: 'Blue 3',
    make: 'Tesla' as const,
    model: '3',
    year: '2019',
  },
  navigationCapability: { available: true, reason: null },
  planningContext: {
    activities: getPlanActivityCatalog(),
    vehicleProfile: null,
    liveBatteryPercent: 62,
  },
  addressSuggestion: {
    providerId: 'mapbox-sa',
    primary: 'San Antonio',
    secondary: 'Texas, United States',
  },
  resolvedAddress: {
    full: 'San Antonio, Texas, United States',
    primary: 'San Antonio',
    secondary: 'Texas, United States',
    coordinate: { lat: 29.42, lng: -98.49 },
  },
  planRun(runId: string) {
    const href = `/api/plan-runs/${runId}`;
    return {
      runId,
      status: 'pending' as const,
      links: {
        self: { href, method: 'GET' as const },
        execution: { href: `${href}/execution`, method: 'POST' as const },
        cancellation: { href, method: 'PATCH' as const },
      },
    };
  },
  planResult: makePlanResult(),
  problem: {
    type: 'https://ev-agent.com/problems/unauthorized',
    title: 'Unauthorized',
    status: 401,
    detail: 'Sign in to continue.',
    code: 'UNAUTHORIZED',
  },
};
