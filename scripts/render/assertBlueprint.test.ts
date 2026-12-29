import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync('render.yaml', 'utf8');

function validate(yaml: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'render-blueprint-'));
  try {
    writeFileSync(join(cwd, 'render.yaml'), yaml);
    return spawnSync(
      resolve('node_modules/.bin/tsx'),
      [resolve('scripts/render/assertBlueprint.ts')],
      {
        cwd,
        encoding: 'utf8',
      },
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

describe('Render Blueprint', () => {
  it('accepts the single free production stack', () => {
    const result = validate(source);
    expect(result.status, result.stderr).toBe(0);
  });

  it.each([
    ['name: production', 'name: preview'],
    ['- ev-agent.com', '- evagent.com'],
    ['https://ev-agent.com', 'https://www.ev-agent.com'],
    ['plan: free', 'plan: starter'],
    ['plan: free\n            postgres', 'plan: basic\n            postgres'],
    ['npm run db:migrate:node && ', ''],
    [
      'startCommand:',
      'preDeployCommand: npm run db:migrate:node\n            startCommand:',
    ],
    ['ev-agent-db', 'another-db'],
    [
      'name: ev-agent\n            runtime',
      'name: old-web\n            runtime',
    ],
    ['- name: ev-agent-db', '- name: old-db'],
    ['ipAllowList: []', 'ipAllowList: [{source: 0.0.0.0/0}]'],
    ["value: '25'", "value: '250'"],
    ['projects:', 'services: []\nprojects:'],
  ])('rejects changing %s to %s', (from, to) => {
    const result = validate(source.replace(from, to));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ZodError');
  });
});
