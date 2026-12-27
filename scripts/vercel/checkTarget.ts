import { strict as assert } from 'node:assert';

const {
  VERCEL_PROJECT_ID: projectId = '',
  VERCEL_ORG_ID: teamId,
  VERCEL_TOKEN: token,
  RELEASE_MODE: mode,
  DEPLOYMENT_ID: deploymentId,
  GITHUB_SHA: sha,
} = process.env;
assert(
  projectId.startsWith('prj_') && teamId?.startsWith('team_') && token,
  'Missing Vercel project, team or token',
);

async function lookup(path: string) {
  const response = await fetch(
    `https://api.vercel.com/${path}${path.includes('?') ? '&' : '?'}teamId=${teamId}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'error',
    },
  );
  assert(response.ok, `Vercel target lookup failed (${response.status})`);
  return response.json();
}

const project = await lookup(`v9/projects/${encodeURIComponent(projectId)}`);
assert(
  project.id === projectId &&
    project.accountId === teamId &&
    project.name === process.env.VERCEL_PROJECT_NAME,
  'Unexpected Vercel project',
);
const filter = mode === 'bootstrap' ? '' : '&target=production&state=READY';
const { deployments } = await lookup(
  `v7/deployments?projectId=${encodeURIComponent(projectId)}&limit=1${filter}`,
);
if (mode === 'bootstrap') {
  assert(
    deployments.length === 0,
    'Refusing to bootstrap an existing deployment',
  );
} else {
  assert(
    deployments[0]?.readyState === 'READY',
    'Bootstrap the production placeholder first',
  );
}
if (mode === 'promote') {
  assert(deploymentId && /^dpl_[a-zA-Z0-9]+$/.test(deploymentId));
  const deployment = await lookup(`v13/deployments/${deploymentId}`);
  assert(
    deployment.projectId === projectId &&
      deployment.target === 'production' &&
      deployment.readyState === 'READY' &&
      deployment.meta?.releaseSha === sha &&
      deployment.meta?.releaseMode === 'production',
    'Expected a staged production build of this commit',
  );
}
