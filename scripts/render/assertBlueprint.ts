import { readFileSync } from 'node:fs';
import { z } from 'zod';

// CI runs this entry point with Bun, while the app uses Vite's global types.
declare const Bun: { YAML: { parse(source: string): unknown } };

const databaseName = 'ev-agent-db';
const domain = 'ev-agent.com';
const web = z.object({
  type: z.literal('web'),
  name: z.literal('ev-agent'),
  domains: z.tuple([z.literal(domain)]),
  plan: z.literal('free'),
  healthCheckPath: z.literal('/health'),
  autoDeployTrigger: z.literal('off'),
  preDeployCommand: z.never().optional(),
  startCommand: z.literal('bun run db:migrate && bun run start:bun'),
  envVars: z.array(z.object({ key: z.string() }).passthrough()),
});
const database = z.object({
  name: z.literal(databaseName),
  plan: z.literal('free'),
  postgresMajorVersion: z.literal('18'),
  ipAllowList: z.tuple([]),
});
const production = z.strictObject({
  name: z.literal('production'),
  services: z.tuple([web]),
  databases: z.tuple([database]),
});
const project = z.strictObject({
  name: z.literal('ev-agent'),
  environments: z.tuple([production]),
});
const blueprint = z.strictObject({
  previews: z.object({ generation: z.literal('off') }),
  projects: z.tuple([project]),
});

const source = readFileSync('render.yaml', 'utf8');
const config = blueprint.parse(Bun.YAML.parse(source));
const [service] = config.projects[0].environments[0].services;
const variables = Object.fromEntries(
  service.envVars.map(({ key, ...settings }) => [key, settings]),
);
z.object({
  DATABASE_URL: z.strictObject({
    fromDatabase: z.object({
      name: z.literal(databaseName),
      property: z.literal('connectionString'),
    }),
  }),
  NODE_ENV: z.object({ value: z.literal('production') }),
  OAUTH_BASE_URL: z.strictObject({ value: z.literal(`https://${domain}`) }),
  PLANNER_ENABLED: z.object({ value: z.literal('true') }),
  PLANNER_DAILY_START_LIMIT: z.object({ value: z.literal('25') }),
  TESLA_SEND_ITINERARY_ENABLED: z.object({ value: z.literal('false') }),
}).parse(variables);

console.log('Verified one free Render production stack.');
