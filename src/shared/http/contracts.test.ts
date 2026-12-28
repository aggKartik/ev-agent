import { describe, expect, it } from 'vitest';
import { planStreamEventSchema } from '#/shared/plan/contracts';
import { makePlanResult } from '#/shared/plan/testFactories';
import {
  addressLookupSchema,
  cancelRunSchema,
  connectionSchema,
  planRunSchema,
  profilePatchSchema,
  vehiclePatchSchema,
} from './contracts';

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
});
