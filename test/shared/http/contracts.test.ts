import { describe, expect, it } from 'vitest';
import {
  addressLookupSchema,
  cancelRunSchema,
  connectionSchema,
  planRunSchema,
  profilePatchSchema,
  teslaFleetSnapshotSchema,
  vehiclePatchSchema,
  vehicleReadSchema,
  vehicleSelectionResponseSchema,
  vehicleSelectionSchema,
} from '#/shared/http/contracts';
import { planStreamEventSchema } from '#/shared/plan/contracts';
import { makePlanResult } from '#test/support/testFactories';

describe('HTTP contracts', () => {
  it('decodes wire dates and nullable accounts', () => {
    const account = { linked: true, scope: 'read', expiresAt: new Date() };
    expect(
      connectionSchema.parse(JSON.parse(JSON.stringify(account))).expiresAt,
    ).toBe(account.expiresAt.toISOString());
    expect(
      connectionSchema.parse({ linked: false, scope: null, expiresAt: null })
        .linked,
    ).toBe(false);
  });
  it('distinguishes provider lookup and reverse geocoding', () => {
    const lookup = { providerId: 'place', sessionToken: 'session' };
    const reverse = { coordinate: { lat: 40, lng: -72 } };
    expect(addressLookupSchema.parse(lookup)).toEqual(lookup);
    expect(addressLookupSchema.parse(reverse)).toEqual(reverse);
    expect(
      addressLookupSchema.safeParse({ ...lookup, ...reverse }).success,
    ).toBe(false);
  });
  it('allows explicit override removal and rejects unknown patch fields', () => {
    const patch = { overrides: { usableRangeMiles: null } };
    expect(vehiclePatchSchema.parse(patch)).toEqual(patch);
    expect(
      vehiclePatchSchema.safeParse({ preferences: { owner: 1 } }).success,
    ).toBe(false);
    expect(
      vehiclePatchSchema.parse({
        preferences: { targetArrivalSocPercent: 18 },
      }),
    ).toEqual({ preferences: { targetArrivalSocPercent: 18 } });
    expect(
      vehiclePatchSchema.safeParse({
        preferences: { targetArrivalSocPercent: 18.5 },
      }).success,
    ).toBe(false);
    expect(
      vehiclePatchSchema.safeParse({
        preferences: { postChargeSocPercent: 85.5 },
      }).success,
    ).toBe(false);
    expect(vehicleSelectionSchema.parse({ teslaVehicleId: '99' })).toEqual({
      teslaVehicleId: '99',
    });
    expect(
      vehicleSelectionSchema.safeParse({ teslaVehicleId: '99', extra: true })
        .success,
    ).toBe(false);
    expect(
      profilePatchSchema.safeParse({ firstName: 'Eve', id: 2 }).success,
    ).toBe(false);
    expect(cancelRunSchema.safeParse({ status: 'completed' }).success).toBe(
      false,
    );
  });
  it('accepts a pending run and the existing result event on the wire', () => {
    const runId = crypto.randomUUID();
    const href = `/api/plan-runs/${runId}`;
    const pending = {
      runId,
      status: 'pending',
      links: {
        self: { href, method: 'GET' },
        execution: { href: `${href}/execution`, method: 'POST' },
      },
    };
    expect(planRunSchema.parse(pending)).toEqual(pending);
    const event = { type: 'result', result: makePlanResult() };
    expect(
      planStreamEventSchema.parse(JSON.parse(JSON.stringify(event))),
    ).toEqual(event);
  });
  it('accepts vehicle and fleet REST representations', () => {
    const vehicle = {
      id: 1,
      userId: 42,
      make: 'Tesla',
      model: 'Model Y',
      year: '2020',
      vin: '5YJYGDEE0LF000000',
      teslaVehicleId: '99',
      targetArrivalSocPercent: 15,
      postChargeSocPercent: 85,
      overrideUsableRangeMiles: 210,
      overrideBatteryCapacityKwh: null,
      overrideConsumptionWhPerMile: null,
      overrideConnectorTypes: null,
    };
    const profile = {
      identity: {
        make: 'Tesla',
        model: 'Model Y',
        year: '2020',
        vin: '5YJYGDEE0LF000000',
        teslaVehicleId: '99',
      },
      vehicleLabel: 'Tesla Model Y',
      usableRangeMiles: 210,
      batteryCapacityKWh: 75,
      consumptionWhPerMile: 250,
      connectorTypes: ['tesla'],
      preferences: { targetArrivalSocPercent: 15, postChargeSocPercent: 85 },
      hasCatalogMatch: true,
    };
    expect(vehicleReadSchema.parse({ vehicle, profile })).toMatchObject({
      vehicle: { teslaVehicleId: '99' },
    });
    expect(
      vehicleSelectionResponseSchema.parse({
        teslaVehicleId: '99',
        vehicle,
        profile,
        links: { vehicle: { href: '/api/me/vehicle', method: 'GET' } },
      }).links.vehicle.href,
    ).toBe('/api/me/vehicle');
    expect(
      teslaFleetSnapshotSchema.parse({
        vehicles: [
          {
            id: '99',
            vin: '5YJYGDEE0LF000000',
            displayName: 'Roadtrip',
            onboardingIdentity: {
              id: '99',
              vin: '5YJYGDEE0LF000000',
              displayName: 'Roadtrip',
              make: 'Tesla',
              model: 'Model Y',
              year: '2020',
            },
          },
        ],
        refreshedAt: '2026-05-17T12:00:00.000Z',
      }).vehicles,
    ).toHaveLength(1);
  });
});
