import type { BulkDownloadProgress } from "../../shared/bulk-download";

export function isBulkDownloadActive(progress: BulkDownloadProgress | null): boolean {
  return progress?.phase === "preparing" || progress?.phase === "downloading";
}

// Whole percent of the games this run is after, null until the count is known
export function bulkPercent(progress: BulkDownloadProgress): number | null {
  if (progress.phase === "preparing") return null;
  if (progress.gamesTotal === 0) return 100;
  return Math.min(100, Math.round((progress.gamesDone / progress.gamesTotal) * 100));
}

// Time left at the pace of the games stored so far; unknown before the first batch lands
export function bulkEtaMs(progress: BulkDownloadProgress, now: number): number | null {
  if (progress.phase !== "downloading" || progress.gamesDone === 0) return null;
  const perGame = (now - progress.startedAt) / progress.gamesDone;
  return perGame * (progress.gamesTotal - progress.gamesDone);
}
