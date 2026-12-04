// What the scanner compares between two scans. No imports, so a script can test this.

export type ScanCounts = Record<string, number>;

// Gaps that appeared and gaps that went away since the last scan of the same scope. A check the
// last scan did not have counts from zero, one it had but this scan lacks is left out.
export function scanDelta(
  previous: ScanCounts,
  current: ScanCounts,
): { added: number; fixed: number } {
  let added = 0;
  let fixed = 0;
  for (const [id, now] of Object.entries(current)) {
    const before = previous[id] ?? 0;
    if (now > before) added += now - before;
    else fixed += before - now;
  }
  return { added, fixed };
}

// One check's gaps among the games a download touched. before is null when the games were not
// stored before the run (New games).
export type VerifyLine = { id: string; before: number | null; after: number };

// Only checks with gaps before or after the run
export function verifySummary(before: ScanCounts | null, after: ScanCounts): VerifyLine[] {
  return Object.entries(after)
    .map(([id, now]) => ({ id, before: before ? (before[id] ?? 0) : null, after: now }))
    .filter((line) => (line.before ?? 0) > 0 || line.after > 0);
}

// Which accounts and queues a scan covers, as the scan report keys it
export type ScanScope = {
  puuid: string | null;
  puuids?: string[];
  everything?: boolean;
  queue?: number;
};

// The report key of a scope. Accounts go in hashed (the report sits in the logs folder, which
// gets handed on); the caller passes the hash so this file stays free of Node imports.
export function scopeKey(scope: ScanScope, hash: (text: string) => string): string {
  const accounts = scope.everything
    ? "everything"
    : scope.puuids
      ? `picked:${hash([...scope.puuids].sort().join(","))}`
      : scope.puuid
        ? hash(scope.puuid)
        : "all";
  // Everything takes in the hidden queues too, so its "no queue" is not the views' one
  return `${accounts}|${scope.queue ?? (scope.everything ? "any" : "visible")}`;
}
