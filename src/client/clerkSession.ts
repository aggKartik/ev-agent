export type ClerkSessionSnapshot = {
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
};

let snapshot: ClerkSessionSnapshot = {
  isLoaded: false,
  isSignedIn: false,
  userId: null,
};

const waiters = new Set<() => void>();

export function getClerkSession(): ClerkSessionSnapshot {
  return snapshot;
}

export function setClerkSession(next: ClerkSessionSnapshot) {
  snapshot = next;
  if (!next.isLoaded) return;
  for (const waiter of waiters) waiter();
  waiters.clear();
}

export function waitForClerkReady(): Promise<ClerkSessionSnapshot> {
  if (snapshot.isLoaded) return Promise.resolve(snapshot);
  return new Promise((resolve) => {
    waiters.add(() => resolve(snapshot));
  });
}

export function resetClerkSessionForTests() {
  snapshot = { isLoaded: false, isSignedIn: false, userId: null };
  waiters.clear();
}
