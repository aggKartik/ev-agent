import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Render Blueprint', () => {
  it('declares a free preview-only stack with a /health check', () => {
    const source = readFileSync('render.yaml', 'utf8');

    expect(source).toContain('name: preview');
    expect(source).not.toContain('name: production');
    expect(source.match(/plan: free/g)).toHaveLength(2);
    expect(source.match(/healthCheckPath: \/health/g)).toHaveLength(1);
    expect(source).toContain(
      'startCommand: bun run db:migrate && bun run start:bun',
    );
  });
});
