// Bulk download of full match data from the history service: planning and progress shape.

// 100 games of timeline are about 107 MB, so a batch stays at half of that
export const BULK_BATCH_SIZE = 50;

export type BulkBatch = { startIndex: number; count: number };

// The service lists a player's games newest first and serves them by position, so a batch
// is a run of positions. Runs without a game we still lack are skipped.
export function planBatches(
  ids: readonly number[],
  missing: ReadonlySet<number>,
  size = BULK_BATCH_SIZE,
): BulkBatch[] {
  const batches: BulkBatch[] = [];
  for (let start = 0; start < ids.length; start += size) {
    const run = ids.slice(start, start + size);
    if (run.some((id) => missing.has(id))) batches.push({ startIndex: start, count: run.length });
  }
  return batches;
}

// Retry-After is seconds, or a date; anything else gets the fallback
export function retryAfterMs(header: string | null, fallbackMs = 30_000, now = Date.now()): number {
  if (!header) return fallbackMs;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? fallbackMs : Math.max(0, date - now);
}

export type BulkDownloadPhase = "preparing" | "downloading" | "done" | "error";

export type BulkDownloadProgress = {
  phase: BulkDownloadPhase;
  // Account being worked on, "name#tag"
  account: string | null;
  accountIndex: number;
  accountCount: number;
  // Games of the whole run we still lack and the service has, and how many are stored
  gamesTotal: number;
  gamesDone: number;
  // Games of this run the service did not return
  gamesMissing: number;
  // Position range of the batch in flight within the account's list
  rangeFrom: number;
  rangeTo: number;
  listTotal: number;
  bytes: number;
  startedAt: number;
  // When a rate limit pause ends
  waitUntil: number | null;
  cancelled: boolean;
  error: string | null;
};
