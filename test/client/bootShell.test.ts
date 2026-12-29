/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest';
import { hideBootShellWhenRootHasContent } from '#/client/bootShell';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('hideBootShellWhenRootHasContent', () => {
  it('keeps the boot shell until the root has rendered text', async () => {
    document.body.innerHTML =
      '<div id="boot-shell">Loading…</div><div id="root"></div>';
    const root = document.getElementById('root');
    if (!root) {
      throw new Error('missing root');
    }

    hideBootShellWhenRootHasContent(root);
    expect(document.getElementById('boot-shell')).not.toBeNull();

    root.textContent = 'Loading…';
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(document.getElementById('boot-shell')).toBeNull();
  });
});
