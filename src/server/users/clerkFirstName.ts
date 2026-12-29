export function clerkFirstName(user: {
  firstName?: string | null;
  fullName?: string | null;
}): string | null {
  const first = user.firstName?.trim();
  if (first) return first;
  const full = user.fullName?.trim();
  if (full) return full.split(/\s+/)[0] ?? null;
  return null;
}
