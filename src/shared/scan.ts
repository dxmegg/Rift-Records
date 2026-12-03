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
