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

export const vehiclePatchSchema = z.strictObject({
  overrides: upsertOverridesInputSchema.shape.overrides
    .unwrap()
    .strict()
    .optional(),
  preferences: upsertOverridesInputSchema.shape.preferences
    .unwrap()
    .strict()
    .optional(),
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
