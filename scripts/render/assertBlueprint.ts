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
if (count(/healthCheckPath: \/health/g) !== 2) {
  fail('Preview and production must health-check /health.');
}
if (count(/startCommand: bun run start:bun/g) !== 2) {
  fail('Preview and production must start with bun run start:bun.');
}
if (count(/preDeployCommand: bun run db:migrate/g) !== 2) {
  fail('Preview and production must migrate with bun run db:migrate.');
}
if (count(/autoDeployTrigger: 'off'/g) !== 2) {
  fail(
    'Preview and production must keep auto-deploy off until hosted proofs pass.',
  );
}
if (count(/ipAllowList: \[\]/g) !== 2) {
  fail('Preview and production databases must allow private connections only.');
}

console.log('Render Blueprint looks complete.');
