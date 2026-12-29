import { z } from 'zod';
import {
  addressRetrieveSchema,
  addressReverseGeocodeSchema,
} from '#/shared/plan/contracts';
import { upsertOverridesInputSchema } from '#/shared/vehicles/contracts';

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int().min(400).max(599),
  detail: z.string(),
  code: z.string(),
  runId: z.uuid().optional(),
});

export const profileSchema = z.object({
  firstName: z.string().nullable(),
  onboarded: z.boolean(),
});
export const profilePatchSchema = z.strictObject({
  firstName: z.string().trim().min(1).max(64),
});
export const connectionSchema = z.object({
  linked: z.boolean(),
  scope: z.string().nullable(),
  expiresAt: z.iso.datetime().nullable(),
});

export const vehicleSelectionSchema = z.strictObject({
  teslaVehicleId: z.string().min(1).max(64),
});

export const vehiclePatchSchema = z.strictObject({
  overrides: upsertOverridesInputSchema.shape.overrides
    .unwrap()
    .strict()
    .optional(),
  preferences: z
    .strictObject({
      targetArrivalSocPercent: z.number().min(0).max(100).optional(),
      postChargeSocPercent: z.number().min(50).max(100).optional(),
    })
    .optional(),
});

const vehicleLinkSchema = z.object({
  href: z.string(),
  method: z.literal('GET'),
});

export const vehicleReadSchema = z.object({
  vehicle: z.object({
    id: z.int(),
    userId: z.int(),
    make: z.string(),
    model: z.string(),
    year: z.string(),
    vin: z.string().nullable(),
    teslaVehicleId: z.string().nullable(),
    targetArrivalSocPercent: z.number(),
    postChargeSocPercent: z.number(),
    overrideUsableRangeMiles: z.number().nullable(),
    overrideBatteryCapacityKwh: z.number().nullable(),
    overrideConsumptionWhPerMile: z.number().nullable(),
    overrideConnectorTypes: z.array(z.string()).nullable(),
  }),
  profile: z.object({
    identity: z.object({
      make: z.string(),
      model: z.string(),
      year: z.string(),
      vin: z.string().optional(),
      teslaVehicleId: z.string().optional(),
    }),
    vehicleLabel: z.string(),
    usableRangeMiles: z.number(),
    batteryCapacityKWh: z.number(),
    consumptionWhPerMile: z.number(),
    connectorTypes: z.array(z.string()),
    preferences: z.object({
      targetArrivalSocPercent: z.number(),
      postChargeSocPercent: z.number(),
    }),
    hasCatalogMatch: z.boolean(),
  }),
});

export const vehicleSelectionResponseSchema = vehicleReadSchema.extend({
  teslaVehicleId: z.string(),
  links: z.object({
    vehicle: vehicleLinkSchema,
  }),
});

export const teslaFleetSnapshotSchema = z.object({
  vehicles: z.array(
    z.object({
      id: z.string(),
      vin: z.string().nullable(),
      displayName: z.string().nullable(),
      onboardingIdentity: z.object({
        id: z.string(),
        vin: z.string().nullable(),
        displayName: z.string().nullable(),
        make: z.literal('Tesla'),
        model: z.string().nullable(),
        year: z.string().nullable(),
      }),
    }),
  ),
  refreshedAt: z.iso.datetime(),
});

export const addressLookupSchema = z.union([
  addressRetrieveSchema.strict(),
  addressReverseGeocodeSchema.strict(),
]);

export const cancelRunSchema = z.strictObject({
  status: z.literal('canceled'),
});
export const planRunSchema = z.object({
  runId: z.uuid(),
  status: z.enum([
    'pending',
    'running',
    'canceling',
    'completed',
    'failed',
    'canceled',
    'interrupted',
    'expired',
  ]),
  links: z.object({
    self: z.object({ href: z.string(), method: z.literal('GET') }),
    execution: z
      .object({ href: z.string(), method: z.literal('POST') })
      .optional(),
    cancellation: z
      .object({ href: z.string(), method: z.literal('PATCH') })
      .optional(),
  }),
});
export type PlanRun = z.infer<typeof planRunSchema>;
