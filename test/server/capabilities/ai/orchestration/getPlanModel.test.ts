import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '#/server/common/config/env';

const createVertex = vi.fn(
  (settings: { project: string; location: string }) => {
    return (modelId: string) => ({ provider: 'vertex', modelId, settings });
  },
);
const createGoogleGenerativeAI = vi.fn((settings: { apiKey: string }) => {
  return (modelId: string) => ({ provider: 'google', modelId, settings });
});

vi.mock('@ai-sdk/google-vertex', () => ({
  createVertex,
}));
vi.mock('@ai-sdk/google', () => ({
  createGoogleGenerativeAI,
}));

const { getPlanModel } = await import(
  '#/server/capabilities/ai/orchestration/getPlanModel'
);

describe('getPlanModel', () => {
  const original = {
    GEMINI_API_KEY: env.GEMINI_API_KEY,
    GEMINI_MODEL: env.GEMINI_MODEL,
    GOOGLE_VERTEX_PROJECT: env.GOOGLE_VERTEX_PROJECT,
    GOOGLE_VERTEX_LOCATION: env.GOOGLE_VERTEX_LOCATION,
  };

  afterEach(() => {
    env.GEMINI_API_KEY = original.GEMINI_API_KEY;
    env.GEMINI_MODEL = original.GEMINI_MODEL;
    env.GOOGLE_VERTEX_PROJECT = original.GOOGLE_VERTEX_PROJECT;
    env.GOOGLE_VERTEX_LOCATION = original.GOOGLE_VERTEX_LOCATION;
    createVertex.mockClear();
    createGoogleGenerativeAI.mockClear();
  });

  it('uses Agent Platform ADC when GOOGLE_VERTEX_PROJECT is set', () => {
    env.GOOGLE_VERTEX_PROJECT = 'ev-agent-preview';
    env.GOOGLE_VERTEX_LOCATION = 'global';
    env.GEMINI_API_KEY = undefined;
    env.GEMINI_MODEL = undefined;

    expect(getPlanModel()).toMatchObject({
      provider: 'vertex',
      modelId: 'gemini-2.5-pro',
    });
    expect(createVertex).toHaveBeenCalledWith({
      project: 'ev-agent-preview',
      location: 'global',
    });
    expect(createGoogleGenerativeAI).not.toHaveBeenCalled();
  });

  it('defaults Vertex location to global', () => {
    env.GOOGLE_VERTEX_PROJECT = 'ev-agent-production';
    env.GOOGLE_VERTEX_LOCATION = undefined;
    env.GEMINI_MODEL = 'gemini-2.5-pro';

    getPlanModel();
    expect(createVertex).toHaveBeenCalledWith({
      project: 'ev-agent-production',
      location: 'global',
    });
  });

  it('falls back to the Gemini API key when Vertex is not configured', () => {
    env.GOOGLE_VERTEX_PROJECT = undefined;
    env.GEMINI_API_KEY = 'gemini-test';
    env.GEMINI_MODEL = undefined;

    expect(getPlanModel()).toMatchObject({
      provider: 'google',
      modelId: 'gemini-2.5-pro',
    });
    expect(createGoogleGenerativeAI).toHaveBeenCalledWith({
      apiKey: 'gemini-test',
    });
    expect(createVertex).not.toHaveBeenCalled();
  });
});
