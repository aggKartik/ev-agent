import { readFileSync } from 'node:fs';

const source = readFileSync('render.yaml', 'utf8');

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function count(pattern: RegExp): number {
  return source.match(pattern)?.length ?? 0;
}

if (!source.includes('generation: off')) {
  fail('Preview environments must stay off.');
}
if (!source.includes('name: ev-agent')) {
  fail('Blueprint must declare the ev-agent project.');
}
if (source.includes('name: production')) {
  fail('This Blueprint is preview-only.');
}
if (count(/plan: free/g) !== 2) {
  fail('Preview web service and Postgres must use free plans.');
}
if (count(/healthCheckPath: \/health/g) !== 1) {
  fail('Preview must health-check /health.');
}
if (!source.includes('startCommand: bun run db:migrate && bun run start:bun')) {
  fail('Preview must migrate, then start with bun run start:bun.');
}
if (source.includes('preDeployCommand:')) {
  fail('Free web services cannot use preDeployCommand.');
}
if (count(/autoDeployTrigger: 'off'/g) !== 1) {
  fail('Preview must keep auto-deploy off until hosted proofs pass.');
}
if (count(/ipAllowList: \[\]/g) !== 1) {
  fail('Preview database must allow private connections only.');
}

console.log('Render Blueprint looks complete.');
