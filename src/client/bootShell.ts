export function hideBootShellWhenRootHasContent(root: HTMLElement) {
  const boot = document.getElementById('boot-shell');
  if (!boot) {
    return;
  }

  const hideIfReady = () => {
    if (root.textContent?.trim()) {
      boot.remove();
      return true;
    }
    return false;
  };

  if (hideIfReady()) {
    return;
  }

  const observer = new MutationObserver(() => {
    if (hideIfReady()) {
      observer.disconnect();
    }
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}
