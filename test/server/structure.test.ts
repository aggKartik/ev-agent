import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SERVER_ROOT = 'src/server';
const BROWSER_ROOTS = [
  'src/client',
  'src/features',
  'src/components',
  'src/styles',
];
const BROWSER_LIB_FILES = [
  'src/lib/api.ts',
  'src/lib/http.ts',
  'src/lib/ndjson.ts',
  'src/lib/queryKeys.ts',
  'src/lib/sessionToken.ts',
];
const WRITE_METHODS = [
  'insertInto',
  'updateTable',
  'deleteFrom',
  'mergeInto',
  'replaceInto',
];

function posix(file: string): string {
  return file.replaceAll('\\', '/');
}

function walk(path: string, files: string[]) {
  if (statSync(path).isFile()) {
    if (/\.(ts|tsx)$/.test(path)) files.push(path);
    return;
  }
  for (const entry of readdirSync(path)) walk(join(path, entry), files);
}

function sourceFiles(root: string): string[] {
  const files: string[] = [];
  walk(root, files);
  return files;
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
}

function isModuleSpecifier(
  node: ts.Node,
): node is ts.ImportDeclaration | ts.ExportDeclaration {
  return ts.isImportDeclaration(node) || ts.isExportDeclaration(node);
}

function importSpecifiers(file: string): string[] {
  const specs: string[] = [];
  const visit = (node: ts.Node) => {
    if (isModuleSpecifier(node) && node.moduleSpecifier) {
      if (ts.isStringLiteral(node.moduleSpecifier))
        specs.push(node.moduleSpecifier.text);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const argument = node.arguments[0];
      if (argument && ts.isStringLiteral(argument)) specs.push(argument.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return specs;
}

function existingFile(candidate: string): string | null {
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

function resolveLocalImport(
  fromFile: string,
  specifier: string,
): string | null {
  if (specifier.startsWith('#/'))
    return existingFile(join('src', specifier.slice(2)));
  if (specifier.startsWith('.'))
    return existingFile(resolve(dirname(fromFile), specifier));
  return null;
}

function isBrowserFile(file: string): boolean {
  const normalized = posix(file);
  if (BROWSER_LIB_FILES.includes(normalized)) return true;
  return BROWSER_ROOTS.some(
    (root) => normalized === root || normalized.startsWith(`${root}/`),
  );
}

function isPrivateMember(member: ts.ClassElement): boolean {
  const flags = ts.getCombinedModifierFlags(member);
  return Boolean(
    flags & ts.ModifierFlags.Private || flags & ts.ModifierFlags.Protected,
  );
}

function publicMethodNames(statement: ts.ClassDeclaration): string[] {
  const names: string[] = [];
  for (const member of statement.members) {
    if (!ts.isMethodDeclaration(member) || !member.name) continue;
    if (isPrivateMember(member)) continue;
    names.push(member.name.getText());
  }
  return names;
}

function classMembers(
  file: string,
): { name: string; publicMethods: string[] }[] {
  const classes: { name: string; publicMethods: string[] }[] = [];
  for (const statement of parse(file).statements) {
    if (!ts.isClassDeclaration(statement) || !statement.name) continue;
    classes.push({
      name: statement.name.text,
      publicMethods: publicMethodNames(statement),
    });
  }
  return classes;
}

function filesInRole(role: 'commands' | 'queries' | 'helpers'): string[] {
  return sourceFiles(SERVER_ROOT).filter((file) => {
    const path = posix(file);
    if (role === 'helpers') return path.includes('/helpers/');
    return path.includes('/modules/') && path.includes(`/${role}/`);
  });
}

function resolvedImports(file: string): string[] {
  return importSpecifiers(file)
    .map((specifier) => resolveLocalImport(file, specifier))
    .filter((resolved): resolved is string => resolved !== null);
}

function cycleIn(graph: Map<string, string[]>): string[] | null {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];

  const visit = (node: string): string[] | null => {
    if (visiting.has(node)) return [...stack.slice(stack.indexOf(node)), node];
    if (visited.has(node)) return null;
    visiting.add(node);
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
    return null;
  };

  for (const node of graph.keys()) {
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return null;
}

function graphFrom(
  files: string[],
  keep: (resolved: string) => boolean,
): Map<string, string[]> {
  const graph = new Map<string, string[]>();
  for (const file of files) graph.set(file, resolvedImports(file).filter(keep));
  return graph;
}

function importsMatching(
  files: string[],
  matches: (resolved: string) => boolean,
): string[] {
  return files.flatMap((file) =>
    resolvedImports(file)
      .filter(matches)
      .map((resolved) => `${file} -> ${resolved}`),
  );
}

function browserFiles(): string[] {
  return [
    ...BROWSER_ROOTS.flatMap((root) => sourceFiles(root)),
    ...BROWSER_LIB_FILES,
  ];
}

function crossBoundaryOffenders(): string[] {
  return [
    ...importsMatching(sourceFiles(SERVER_ROOT), isBrowserFile),
    ...importsMatching(browserFiles(), (resolved) =>
      posix(resolved).startsWith(`${SERVER_ROOT}/`),
    ),
  ];
}

function commandQueryOffenders(file: string): string[] {
  const classes = classMembers(file);
  if (classes.length !== 1)
    return [`${file} exports ${classes.length} classes`];
  const only = classes[0];
  if (!only) return [`${file} has no class`];
  if (only.publicMethods.length === 1 && only.publicMethods[0] === 'execute')
    return [];
  return [`${file} public methods: ${only.publicMethods.join(', ')}`];
}

function queryWriteOffenders(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const writes = WRITE_METHODS.filter((method) =>
    source.includes(`.${method}(`),
  );
  const commandImports = importSpecifiers(file).filter(
    (specifier) =>
      specifier.includes('/commands/') || specifier.endsWith('.command'),
  );
  return [
    ...writes.map((method) => `${file} calls ${method}`),
    ...commandImports.map((specifier) => `${file} imports ${specifier}`),
  ];
}

function helperOffenders(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const problems: string[] = [];
  if (source.includes('@Injectable(')) problems.push(`${file} is injectable`);
  if (/\bfetch\s*\(/.test(source)) problems.push(`${file} calls fetch`);
  const ioImport = importSpecifiers(file).some(
    (specifier) =>
      specifier === 'kysely' ||
      specifier.includes('/database') ||
      specifier.endsWith('.command') ||
      specifier.endsWith('.query'),
  );
  if (ioImport) problems.push(`${file} imports I/O`);
  return problems;
}

describe('server structure', () => {
  it('keeps server and browser code from importing each other', () => {
    expect(crossBoundaryOffenders()).toEqual([]);
  });

  it('keeps common code from importing feature modules', () => {
    const offenders = sourceFiles('src/server/common').flatMap((file) =>
      resolvedImports(file)
        .filter((resolved) => posix(resolved).startsWith('src/server/modules/'))
        .map((resolved) => `${file} -> ${resolved}`),
    );
    expect(offenders).toEqual([]);
  });

  it('has no circular imports among Nest module files', () => {
    const modules = sourceFiles(SERVER_ROOT).filter((file) =>
      file.endsWith('.module.ts'),
    );
    expect(
      cycleIn(graphFrom(modules, (file) => file.endsWith('.module.ts'))),
    ).toBeNull();
  });

  it('has no circular file imports in the server', () => {
    const files = sourceFiles(SERVER_ROOT);
    expect(
      cycleIn(
        graphFrom(files, (file) => posix(file).startsWith(`${SERVER_ROOT}/`)),
      ),
    ).toBeNull();
  });

  it('gives each command and query one public execute method', () => {
    const files = [...filesInRole('commands'), ...filesInRole('queries')];
    expect(files.flatMap(commandQueryOffenders)).toEqual([]);
  });

  it('keeps queries from writing or calling commands', () => {
    expect(filesInRole('queries').flatMap(queryWriteOffenders)).toEqual([]);
  });

  it('keeps helpers free of injection, database access, and network calls', () => {
    expect(filesInRole('helpers').flatMap(helperOffenders)).toEqual([]);
  });
});
