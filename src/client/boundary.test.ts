import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOTS = [
  'src/features',
  'src/client',
  'src/shared',
  'src/lib/http.ts',
  'src/lib/api.ts',
  'src/lib/ndjson.ts',
  'src/lib/queryKeys.ts',
];

function walk(path: string, files: string[]) {
  const stats = statSync(path);
  if (stats.isFile()) {
    if (
      /\.(ts|tsx)$/.test(path) &&
      !path.endsWith('.test.ts') &&
      !path.endsWith('.test.tsx')
    ) {
      files.push(path);
    }
    return;
  }
  for (const entry of readdirSync(path)) {
    walk(join(path, entry), files);
  }
}

describe('candidate browser boundary', () => {
  it('keeps features, client, and shared modules off server internals', () => {
    const files: string[] = [];
    for (const root of ROOTS) walk(root, files);
    const offenders = files.filter((file) => {
      const source = readFileSync(file, 'utf8');
      return /from ['"]#\/server\//.test(source);
    });
    expect(offenders).toEqual([]);
  });
});
