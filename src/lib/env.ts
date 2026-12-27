import { z } from 'zod';

/**
 * Centralized environment validation.
 *
 * Runtime imports of `env` parse `process.env` and throw if a required key is
 * missing or malformed, so misconfiguration fails at startup rather than deep
 * in a request handler.
 *
 * Production Vite / App Hosting Cloud Build runs without runtime secrets and
 * without VPC access. During that build phase the parser skips required
 * secrets so the bundle can be produced. Runtime still fails closed.
 *
 * `envSchema` is exported for unit-testing the validation rules without
 * relying on `process.env`.
 */

const optionalNonEmpty = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}, z.string().min(1).optional());

const requiredSecret = z.string().trim().min(1);

const envFields = {
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.string().default('3000'),
  DATABASE_URL: z.string().url(),

  // Shared OAuth config. Token encryption is provider-agnostic; the base URL
  // is used to derive per-provider callback URIs as
  // `${OAUTH_BASE_URL}/api/oauth/{slug}/callback`.
  OAUTH_TOKEN_ENCRYPTION_KEY: z.string().optional(),
  OAUTH_BASE_URL: z.string().url().optional(),

  // Tesla integration (namespaced; read only by integrations/tesla/config.ts).
  TESLA_CLIENT_ID: z.string().optional(),
  TESLA_CLIENT_SECRET: z.string().optional(),
  TESLA_REGION: z.enum(['na', 'eu']).default('na'),
  /** EC public key PEM served at `/.well-known/appspecific/com.tesla.3p.public-key.pem` for Fleet partner registration. */
  TESLA_FLEET_PUBLIC_KEY_PEM: z.string().optional(),
  /** HTTPS URL for Tesla's official vehicle-command proxy, used for signed vehicle commands. */
  TESLA_COMMAND_PROXY_URL: z
    .string()
    .url()
    .refine(
      (url) => {
        try {
          return new URL(url).protocol === 'https:';
        } catch {
          return false;
        }
      },
      {
        message: 'TESLA_COMMAND_PROXY_URL must use https://.',
      },
    )
    .optional(),
  /** Enables Send to Tesla after the configured command proxy is verified to support navigation_waypoints_request. */
  TESLA_SEND_ITINERARY_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  PLANNER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  PLANNER_DAILY_START_LIMIT: z.coerce.number().int().positive().default(25),

  // Plan agent LLM. Gemini provider; see
  // `src/server/capabilities/ai/orchestration/getPlanModel.ts`.
  GEMINI_API_KEY: optionalNonEmpty,
  GEMINI_MODEL: z.string().optional(),
  GOOGLE_VERTEX_PROJECT: optionalNonEmpty,
  GOOGLE_VERTEX_LOCATION: optionalNonEmpty,

  // Mapbox token for places + directions tools.
  MAPBOX_TOKEN: requiredSecret,

  // TomTom Long Distance EV Routing prefetch.
  TOMTOM_API_KEY: requiredSecret,

  // OpenChargeMap API key (optional but recommended for higher quotas).
  OPENCHARGEMAP_KEY: z.string().optional(),
};

function requirePlannerCredentials(
  value: {
    GEMINI_API_KEY?: string;
    GOOGLE_VERTEX_PROJECT?: string;
  },
  ctx: z.RefinementCtx,
) {
  if (value.GOOGLE_VERTEX_PROJECT || value.GEMINI_API_KEY) return;
  ctx.addIssue({
    code: 'custom',
    path: ['GEMINI_API_KEY'],
    message:
      'GEMINI_API_KEY is required unless GOOGLE_VERTEX_PROJECT is set for Agent Platform ADC.',
  });
}

export const envSchema = z
  .object(envFields)
  .superRefine(requirePlannerCredentials);

const buildEnvSchema = z.object({
  ...envFields,
  DATABASE_URL: z.string().url().optional(),
  MAPBOX_TOKEN: optionalNonEmpty,
  TOMTOM_API_KEY: optionalNonEmpty,
});

export type Env = z.infer<typeof envSchema>;

type BuildPhaseProcess = {
  env: NodeJS.ProcessEnv;
  argv: readonly string[];
};

export function isBuildPhase(proc: BuildPhaseProcess = process): boolean {
  if (proc.env.EV_AGENT_ENV_MODE === 'build') return true;
  if (proc.env.npm_lifecycle_event === 'build') return true;
  const argv = proc.argv.join(' ');
  return argv.includes('vite') && /\bbuild\b/.test(argv);
}

export function loadEnv(
  source: NodeJS.ProcessEnv = process.env,
  proc: BuildPhaseProcess = process,
): Env {
  if (isBuildPhase(proc)) {
    return buildEnvSchema.parse(source) as Env;
  }
  return envSchema.parse(source);
}

export const env: Env = loadEnv();
