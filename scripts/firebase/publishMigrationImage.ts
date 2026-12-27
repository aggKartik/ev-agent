import { execFileSync } from 'node:child_process';
import { loadReleaseConfig, migrationImageUri } from './releaseConfig';

function run(command: string, args: string[]) {
  execFileSync(command, args, { stdio: 'inherit' });
}

const config = loadReleaseConfig();
const image = migrationImageUri(config.projectId, config.region, config.sha);

console.log(`Publishing migration image ${image}`);
run('gcloud', [
  'auth',
  'configure-docker',
  `${config.region}-docker.pkg.dev`,
  '--quiet',
]);
run('docker', ['build', '-f', 'Dockerfile.migrate', '-t', image, '.']);
run('docker', ['push', image]);
run('gcloud', [
  'run',
  'jobs',
  'update',
  config.migrationJob,
  '--region',
  config.region,
  '--project',
  config.projectId,
  '--image',
  image,
]);
console.log(`Migration job ${config.migrationJob} now runs ${image}`);
