import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';

const output = '.vercel/output';
function readJson(path: string) {
  return JSON.parse(readFileSync(`${output}/${path}`, 'utf8'));
}

const config = readJson('config.json');
assert.equal(config.version, 3);
assert(
  config.routes.some((route: { dest?: string }) => route.dest === '/__server'),
  'Missing Nitro server route',
);
const fn = 'functions/__server.func';
const manifest = readJson(`${fn}/.vc-config.json`);
assert.equal(manifest.runtime, 'bun1.x');
assert.equal(manifest.supportsResponseStreaming, true);
assert(existsSync(`${output}/${fn}/${manifest.handler}`));
assert(existsSync(`${output}/static/assets`));
console.log(
  'Verified Bun, streaming handler, static assets and Nitro routing.',
);
