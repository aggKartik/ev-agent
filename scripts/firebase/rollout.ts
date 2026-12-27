import { googleJson, pollUntil } from './googleApi';
import {
  appHostingParent,
  loadReleaseConfig,
  releaseResourceId,
} from './releaseConfig';

type Operation = {
  name?: string;
  done?: boolean;
  error?: { message?: string };
  response?: { name?: string };
};

type Build = {
  name?: string;
  state?: string;
  reconciling?: boolean;
  errors?: Array<{ error?: { message?: string } }>;
};

type Rollout = {
  name?: string;
  state?: string;
  reconciling?: boolean;
  error?: { message?: string };
};

type Traffic = {
  rolloutPolicy?: { disabled?: boolean };
};

const API = 'https://firebaseapphosting.googleapis.com/v1';
const BUILD_FAILURE_STATES = new Set(['FAILED', 'SKIPPED']);
const ROLLOUT_FAILURE_STATES = new Set(['FAILED', 'CANCELLED']);

function firstMessage(
  ...candidates: Array<string | undefined>
): string | undefined {
  return candidates.find((candidate) => Boolean(candidate));
}

function buildFailure(value: Build): string | undefined {
  if (!BUILD_FAILURE_STATES.has(value.state ?? '')) return undefined;
  return firstMessage(value.errors?.[0]?.error?.message, value.state);
}

function rolloutFailure(value: Rollout): string | undefined {
  if (!ROLLOUT_FAILURE_STATES.has(value.state ?? '')) return undefined;
  return firstMessage(value.error?.message, value.state);
}

function requireOperationName(operation: Operation, label: string): string {
  if (operation.name) return operation.name;
  throw new Error(`${label} did not return an operation`);
}

function completedOperation(operation: Operation, label: string): Operation {
  const failure = operation.error?.message;
  if (!failure) return operation;
  throw new Error(`${label} failed: ${failure}`);
}

async function waitForOperation(operation: Operation, label: string) {
  const name = requireOperationName(operation, label);
  if (operation.done) return completedOperation(operation, label);
  return pollUntil(
    label,
    () => googleJson<Operation>(`${API}/${name}`),
    (value) => value.done === true,
    (value) => value.error?.message,
    30 * 60_000,
  );
}

const config = loadReleaseConfig();
const parent = appHostingParent(config);
const runId = process.env.GITHUB_RUN_ID ?? 'local';
const buildId = releaseResourceId('build', config.sha, runId);
const rolloutId = releaseResourceId('rollout', config.sha, runId);

const traffic = await googleJson<Traffic>(`${API}/${parent}/traffic`);
if (traffic.rolloutPolicy?.disabled !== true) {
  throw new Error(
    'Automatic App Hosting rollouts must stay disabled; refusing to release',
  );
}

console.log(`Creating App Hosting build ${buildId} for ${config.sha}`);
const buildOperation = await googleJson<Operation>(
  `${API}/${parent}/builds?buildId=${encodeURIComponent(buildId)}`,
  {
    method: 'POST',
    body: JSON.stringify({
      source: { codebase: { commit: config.sha } },
    }),
  },
);
await waitForOperation(buildOperation, 'App Hosting build');

const build = await pollUntil(
  'App Hosting build readiness',
  () => googleJson<Build>(`${API}/${parent}/builds/${buildId}`),
  (value) => value.state === 'READY' || value.state === 'BUILT',
  buildFailure,
  30 * 60_000,
);
console.log(`Build ${build.name ?? buildId} reached ${build.state}`);

console.log(`Creating App Hosting rollout ${rolloutId}`);
const rolloutOperation = await googleJson<Operation>(
  `${API}/${parent}/rollouts?rolloutId=${encodeURIComponent(rolloutId)}`,
  {
    method: 'POST',
    body: JSON.stringify({
      build: `${parent}/builds/${buildId}`,
    }),
  },
);
await waitForOperation(rolloutOperation, 'App Hosting rollout');

const rollout = await pollUntil(
  'App Hosting rollout completion',
  () => googleJson<Rollout>(`${API}/${parent}/rollouts/${rolloutId}`),
  (value) => value.state === 'SUCCEEDED',
  rolloutFailure,
  30 * 60_000,
);

console.log(
  `Rolled out ${config.sha} to ${config.environment} as ${rollout.name ?? rolloutId}`,
);
