import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Upload an allowlist from a clean checkout. Do not send state, dotfiles,
// infrastructure, local development credentials or test tooling to Vercel.
const mode = process.argv[2];
if (!['bootstrap', 'proof', 'preview', 'production'].includes(mode))
  throw new Error('Unknown deployment mode');
const root = mkdtempSync(join(tmpdir(), 'ev-agent-upload-'));
if (mode === 'bootstrap') {
  const output = join(root, '.vercel/output');
  mkdirSync(join(output, 'static'), { recursive: true });
  writeFileSync(join(output, 'config.json'), JSON.stringify({ version: 3 }));
  writeFileSync(
    join(output, 'static/index.html'),
    '<!doctype html><title>EV Agent</title>Deployment pending',
  );
} else {
  for (const path of [
    'src',
    'public',
    'package.json',
    'bun.lock',
    'tsconfig.json',
    'panda.config.ts',
    'vite.config.ts',
    'postcss.config.cjs',
    'vercel.json',
  ]) {
    cpSync(path, join(root, path), {
      recursive: true,
      filter: (source) =>
        !source.endsWith('.test.ts') && !source.endsWith('.test.tsx'),
    });
  }
  if (mode === 'proof') {
    cpSync(
      'scripts/vercel/proof/searchbox.ts',
      join(root, 'src/server/integrations/mapbox/searchbox.ts'),
    );
    cpSync(
      'scripts/vercel/proof/streamProgress.ts',
      join(root, 'src/server/modules/plan/streamProgress.ts'),
    );
  }
}
console.log(root);
