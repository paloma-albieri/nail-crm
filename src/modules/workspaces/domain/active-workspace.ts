/**
 * Chooses the active workspace for a request. The cookie value is only a preference:
 * it is honoured only if it matches one of the user's memberships (never trusted on its own, BR-002).
 * Otherwise the oldest membership wins.
 */
export function pickActiveWorkspace<T extends { workspaceId: string }>(
  memberships: readonly T[],
  preferredId: string | null | undefined,
): T | null {
  if (memberships.length === 0) return null;
  if (preferredId) {
    const match = memberships.find((m) => m.workspaceId === preferredId);
    if (match) return match;
  }
  return memberships[0] ?? null;
}
