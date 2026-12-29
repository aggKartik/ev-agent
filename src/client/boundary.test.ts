import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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

const FORBIDDEN_SPECIFIERS = [
  '@clerk/tanstack-react-start',
  '@tanstack/react-start',
  '@tanstack/start-storage-context',
  '#/lib/trpc',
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

function importSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const pattern =
    /(?:import|export)\s+(type\s+)?(?:[^'"\n]+from\s+)?['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(pattern)) {
    if (match[1]) continue;
    specs.push(match[2] ?? '');
  }
  return specs;
}

function resolveLocalImport(
  fromFile: string,
  specifier: string,
): string | null {
  let candidate: string | null = null;
  if (specifier.startsWith('#/')) {
    candidate = join('src', specifier.slice(2));
  } else if (specifier.startsWith('.')) {
    candidate = resolve(dirname(fromFile), specifier);
  }
  if (!candidate) return null;
  const bases = [
    candidate,
    `${candidate}.ts`,
    `${candidate}.tsx`,
    join(candidate, 'index.ts'),
    join(candidate, 'index.tsx'),
  ];
  for (const base of bases) {
    try {
      if (statSync(base).isFile()) return base;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

function candidateGraph(entry: string): string[] {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length > 0) {
    const file = stack.pop();
    if (!file || seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const specifier of importSpecifiers(source)) {
      const resolved = resolveLocalImport(file, specifier);
      if (resolved) stack.push(resolved);
    }
  }
  return [...seen];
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

  it('keeps the Vite client graph off Start, Clerk Start, and tRPC', () => {
    const files = candidateGraph('src/client/main.tsx');
    const offenders = files.flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      return importSpecifiers(source)
        .filter((specifier) =>
          FORBIDDEN_SPECIFIERS.some(
            (forbidden) =>
              specifier === forbidden || specifier.startsWith(`${forbidden}/`),
          ),
        )
        .map((specifier) => `${file} -> ${specifier}`);
    });
    expect(offenders).toEqual([]);
  });
});
