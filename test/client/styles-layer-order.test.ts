import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const PANDA_LAYER_ORDER = '@layer reset, base, tokens, recipes, utilities;';

describe('client CSS cascade layers', () => {
  it('loads Panda layers before global styles that use those layers', () => {
    const main = readFileSync('src/client/main.tsx', 'utf8');
    const pandaImport = main.indexOf("import './styles.css'");
    const globalImport = main.indexOf("import './styles/global.css'");

    expect(pandaImport).toBeGreaterThan(-1);
    expect(globalImport).toBeGreaterThan(-1);
    expect(pandaImport).toBeLessThan(globalImport);
  });

  it('declares Panda layer order in global.css before any layered rules', () => {
    const globalCss = readFileSync('src/client/styles/global.css', 'utf8');
    const orderAt = globalCss.indexOf(PANDA_LAYER_ORDER);
    const firstLayerBlock = globalCss.search(/@layer\s+(base|utilities)\s*\{/);

    expect(orderAt).toBeGreaterThan(-1);
    expect(firstLayerBlock).toBeGreaterThan(-1);
    expect(orderAt).toBeLessThan(firstLayerBlock);
  });
});
