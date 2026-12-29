import { describe, expect, it } from 'vitest';
import { envSchema, isBuildPhase, loadEnv } from '#/server/common/config/env';

const baseEnv = {
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/ev_agent', // pragma: allowlist secret
  GEMINI_API_KEY: 'gemini-test',
  MAPBOX_TOKEN: 'pk.test',
  TOMTOM_API_KEY: 'tomtom-test',
};

describe('envSchema', () => {
  it('parses a minimal valid env using defaults', () => {
    const parsed = envSchema.parse(baseEnv);
    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.PORT).toBe('3001');
    expect(parsed.TESLA_REGION).toBe('na');
    expect(parsed.GEMINI_API_KEY).toBe('gemini-test');
    expect(parsed.MAPBOX_TOKEN).toBe('pk.test');
    expect(parsed.TOMTOM_API_KEY).toBe('tomtom-test');
  });

  it('validates the planner controls', () => {
    expect(envSchema.parse(baseEnv)).toMatchObject({
      PLANNER_ENABLED: true,
      PLANNER_DAILY_START_LIMIT: 25,
    });
    expect(
      envSchema.parse({
        ...baseEnv,
        PLANNER_ENABLED: 'false',
        PLANNER_DAILY_START_LIMIT: '8',
      }),
    ).toMatchObject({ PLANNER_ENABLED: false, PLANNER_DAILY_START_LIMIT: 8 });
    for (const invalid of [
      { PLANNER_ENABLED: 'yes' },
      { PLANNER_DAILY_START_LIMIT: '0' },
      { PLANNER_DAILY_START_LIMIT: '2.5' },
    ]) {
      expect(envSchema.safeParse({ ...baseEnv, ...invalid }).success).toBe(
        false,
      );
    }
  });

  it('throws when DATABASE_URL is missing', () => {
    const { DATABASE_URL: _drop, ...rest } = baseEnv;
    expect(() => envSchema.parse(rest)).toThrow();
  });

  it('throws when GEMINI_API_KEY is missing and Vertex is not configured', () => {
    const { GEMINI_API_KEY: _drop, ...rest } = baseEnv;
    expect(() => envSchema.parse(rest)).toThrow();
  });

  it('allows a missing GEMINI_API_KEY when GOOGLE_VERTEX_PROJECT is set', () => {
    const { GEMINI_API_KEY: _drop, ...rest } = baseEnv;
    const parsed = envSchema.parse({
      ...rest,
      GOOGLE_VERTEX_PROJECT: 'ev-agent-preview',
      GOOGLE_VERTEX_LOCATION: 'global',
    });
    expect(parsed.GEMINI_API_KEY).toBeUndefined();
    expect(parsed.GOOGLE_VERTEX_PROJECT).toBe('ev-agent-preview');
    expect(parsed.GOOGLE_VERTEX_LOCATION).toBe('global');
  });

  it('throws when MAPBOX_TOKEN is missing', () => {
    const { MAPBOX_TOKEN: _drop, ...rest } = baseEnv;
    expect(() => envSchema.parse(rest)).toThrow();
  });

  it('throws when TOMTOM_API_KEY is missing', () => {
    const { TOMTOM_API_KEY: _drop, ...rest } = baseEnv;
    expect(() => envSchema.parse(rest)).toThrow();
  });

  it('rejects malformed DATABASE_URL', () => {
    expect(() =>
      envSchema.parse({ ...baseEnv, DATABASE_URL: 'not-a-url' }),
    ).toThrow();
  });

  it('accepts a private-IP Cloud SQL DATABASE_URL with TLS', () => {
    const parsed = envSchema.parse({
      ...baseEnv,
      DATABASE_URL:
        'postgresql://ev_agent_app:secret@10.8.0.3:5432/ev_agent?sslmode=require', // pragma: allowlist secret
    });
    expect(parsed.DATABASE_URL).toContain('10.8.0.3');
    expect(parsed.DATABASE_URL).toContain('sslmode=require');
  });

  it('rejects an unknown TESLA_REGION', () => {
    expect(() =>
      envSchema.parse({ ...baseEnv, TESLA_REGION: 'asia' }),
    ).toThrow();
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() =>
      envSchema.parse({ ...baseEnv, NODE_ENV: 'staging' }),
    ).toThrow();
  });

  it('accepts an HTTPS Tesla command proxy URL', () => {
    const parsed = envSchema.parse({
      ...baseEnv,
      TESLA_COMMAND_PROXY_URL: 'https://tesla-command-proxy.example.test',
    });
    expect(parsed.TESLA_COMMAND_PROXY_URL).toBe(
      'https://tesla-command-proxy.example.test',
    );
  });

  it('rejects non-HTTPS Tesla command proxy URLs', () => {
    expect(() =>
      envSchema.parse({
        ...baseEnv,
        TESLA_COMMAND_PROXY_URL: 'http://tesla-command-proxy.example.test',
      }),
    ).toThrow('TESLA_COMMAND_PROXY_URL must use https://.');
  });

  it('defaults Send to Tesla itinerary commands to disabled', () => {
    const parsed = envSchema.parse(baseEnv);
    expect(parsed.TESLA_SEND_ITINERARY_ENABLED).toBe(false);
  });

  it('parses explicit Send to Tesla itinerary enablement', () => {
    const parsed = envSchema.parse({
      ...baseEnv,
      TESLA_SEND_ITINERARY_ENABLED: 'true',
    });
    expect(parsed.TESLA_SEND_ITINERARY_ENABLED).toBe(true);
  });

  it('rejects invalid Send to Tesla itinerary enablement values', () => {
    expect(() =>
      envSchema.parse({
        ...baseEnv,
        TESLA_SEND_ITINERARY_ENABLED: 'yes',
      }),
    ).toThrow();
  });

  it('treats GEMINI_MODEL, Vertex settings, and OPENCHARGEMAP_KEY as optional', () => {
    const parsed = envSchema.parse(baseEnv);
    expect(parsed.GEMINI_MODEL).toBeUndefined();
    expect(parsed.GOOGLE_VERTEX_PROJECT).toBeUndefined();
    expect(parsed.GOOGLE_VERTEX_LOCATION).toBeUndefined();
    expect(parsed.OPENCHARGEMAP_KEY).toBeUndefined();
  });

  it('accepts optional GEMINI_MODEL when provided', () => {
    const parsed = envSchema.parse({
      ...baseEnv,
      GEMINI_MODEL: 'gemini-2.5-flash',
    });
    expect(parsed.GEMINI_MODEL).toBe('gemini-2.5-flash');
  });

  it('rejects empty / whitespace-only required secrets', () => {
    for (const key of ['MAPBOX_TOKEN', 'TOMTOM_API_KEY'] as const) {
      expect(() => envSchema.parse({ ...baseEnv, [key]: '' })).toThrow();
      expect(() => envSchema.parse({ ...baseEnv, [key]: '   ' })).toThrow();
    }
    expect(() => envSchema.parse({ ...baseEnv, GEMINI_API_KEY: '' })).toThrow();
    expect(() =>
      envSchema.parse({ ...baseEnv, GEMINI_API_KEY: '   ' }),
    ).toThrow();
  });
});

describe('loadEnv', () => {
  const runtimeProcess = {
    env: {},
    argv: ['node', '.output/server/index.mjs'],
  };

  const buildProcess = {
    env: { npm_lifecycle_event: 'build' },
    argv: ['node', 'vite', 'build'],
  };

  it('detects the Vite production build phase', () => {
    expect(isBuildPhase(buildProcess)).toBe(true);
    expect(
      isBuildPhase({
        env: { EV_AGENT_ENV_MODE: 'build' },
        argv: ['node'],
      }),
    ).toBe(true);
    expect(isBuildPhase(runtimeProcess)).toBe(false);
  });

  it('allows missing runtime secrets during the production build', () => {
    const parsed = loadEnv({}, buildProcess);
    expect(parsed.DATABASE_URL).toBeUndefined();
    expect(parsed.MAPBOX_TOKEN).toBeUndefined();
  });

  it('fails closed at runtime when required secrets are missing', () => {
    expect(() => loadEnv({}, runtimeProcess)).toThrow();
  });
});
