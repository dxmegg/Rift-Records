// Bulk download of full match data from the history service: planning and progress shape.

// 100 games of timeline are about 107 MB, so a batch stays at half of that
export const BULK_BATCH_SIZE = 50;

export type BulkBatch = { startIndex: number; count: number };

export function sgpPageIds(payload: unknown): number[] {
  if (!Array.isArray(payload))
    throw new Error("The match history service returned an invalid list");
  return payload.map((entry: unknown) => {
    const id =
      typeof entry === "string" && /^(?:[A-Za-z0-9]+_)?[0-9]+$/.test(entry)
        ? Number(entry.split("_").at(-1))
        : entry;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0)
      throw new Error("The match history service returned an invalid match ID");
    return id;
  });
}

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
