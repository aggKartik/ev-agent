import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createVertex } from '@ai-sdk/google-vertex';
import { env } from '#/server/common/config/env';
import { logPlan } from '#/server/common/logging/planLog';

const DEFAULT_MODEL = 'gemini-2.5-pro';
const DEFAULT_VERTEX_LOCATION = 'global';

export function getPlanModel() {
  const modelId = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const vertexProject = env.GOOGLE_VERTEX_PROJECT?.trim();
  logPlan('gemini.model', 'selected', {
    model: modelId,
    reason: vertexProject ? 'vertex' : 'google',
  });

  if (vertexProject) {
    const location =
      env.GOOGLE_VERTEX_LOCATION?.trim() || DEFAULT_VERTEX_LOCATION;
    const vertex = createVertex({
      project: vertexProject,
      location,
    });
    return vertex(modelId);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    logPlan('gemini.model', 'failed', { reason: 'no_api_key' });
    throw new Error(
      'GEMINI_API_KEY is required for the plan agent unless GOOGLE_VERTEX_PROJECT is set. Create a Gemini API key in Google AI Studio: https://aistudio.google.com/app/apikey',
    );
  }

  const google = createGoogleGenerativeAI({ apiKey });
  return google(modelId);
}
