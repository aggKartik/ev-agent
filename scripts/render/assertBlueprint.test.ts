import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Render Blueprint', () => {
  it('declares preview and production with /health checks', () => {
    const source = readFileSync('render.yaml', 'utf8');

    expect(source).toContain('name: preview');
    expect(source).toContain('name: production');
    expect(source.match(/healthCheckPath: \/health/g)).toHaveLength(2);
  });
});
