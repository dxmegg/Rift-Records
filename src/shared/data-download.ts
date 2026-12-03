// The experimental download hub in the Dev tab: what it can run and what it reports.
// No imports, so a script can test this.

export type DataSource =
  | "sgp-bulk"
  | "sgp-single"
  | "lcu-details"
  | "lcu-timeline"
  | "match-v5"
  | "match-v5-ids";

// missing: stored games lacking data · refresh: every stored game again · new: games not stored yet
export type DataMode = "missing" | "refresh" | "new";

export type AccountScope = "current" | "picked" | "all";

// Only what each source can actually do: SGP summaries and LCU timelines don't create games, the
// LCU's game details have nothing to add to a game already stored, and an LCU timeline would
// replace a full one with one lacking the skill order
export const SOURCE_MODES: Record<DataSource, readonly DataMode[]> = {
  "sgp-bulk": ["missing", "refresh"],
  "sgp-single": ["missing", "refresh"],
  "lcu-details": ["new"],
  "lcu-timeline": ["missing"],
  "match-v5": ["missing", "refresh", "new"],
  "match-v5-ids": ["new"],
};

export const SOURCE_LABELS: Record<DataSource, string> = {
  "sgp-bulk": "SGP bulk",
  "sgp-single": "SGP single",
  "lcu-details": "LCU game details",
  "lcu-timeline": "LCU timeline",
  "match-v5": "Match-V5",
  "match-v5-ids": "Match-V5 old IDs",
};

export function isRiotSource(source: DataSource): boolean {
  return source === "match-v5" || source === "match-v5-ids";
}

export type DataDownloadOptions = {
  source: DataSource;
  mode: DataMode;
  scope: AccountScope;
  // Only for the "picked" scope
  puuids?: string[];
};

export type RowResult = "saved" | "skipped" | "failed";

export type DataDownloadRow = {
  at: number;
  gameId: number;
  queueId: number | null;
  account: string;
  source: DataSource;
  result: RowResult;
  added: string;
  reason: string | null;
};

export type LogLevel = "info" | "warn" | "error";

export type DataDownloadLog = { at: number; level: LogLevel; text: string };

export type RateWindow = { max: number; windowMs: number; used: number };

export type RiotPacing = {
  windows: RateWindow[];
  // End of a pause after a 429
  pausedUntil: number | null;
  limitSource: string;
};

export type DataDownloadPhase = "preparing" | "downloading" | "done" | "error";

export type DataDownloadProgress = {
  phase: DataDownloadPhase;
  source: DataSource;
  mode: DataMode;
  step: string;
  account: string | null;
  accountIndex: number;
  accountCount: number;
  done: number;
  skipped: number;
  failed: number;
  total: number;
  bytes: number;
  startedAt: number;
  endedAt: number | null;
  // End of an SGP or LCU pause after a 429
  waitUntil: number | null;
  cancelled: boolean;
  error: string | null;
  riot: RiotPacing | null;
};

export type DataDownloadState = {
  progress: DataDownloadProgress | null;
  rows: DataDownloadRow[];
  logs: DataDownloadLog[];
};

// What changed since the last update: the progress, plus rows and log lines that are new
export type DataDownloadUpdate = DataDownloadState;

export const MAX_ROWS = 500;
export const MAX_LOGS = 1000;

// Appends and drops the oldest past `max`
export function pushCapped<T>(list: T[], items: readonly T[], max: number): void {
  list.push(...items);
  if (list.length > max) list.splice(0, list.length - max);
}

export function downloadStats(progress: DataDownloadProgress, now: number) {
  const elapsedMs = (progress.endedAt ?? now) - progress.startedAt;
  const handled = progress.done + progress.skipped + progress.failed;
  const minutes = elapsedMs / 60_000;
  return {
    elapsedMs,
    percent:
      progress.total > 0 ? Math.min(100, Math.round((handled / progress.total) * 100)) : null,
    perMinute: minutes > 0 ? progress.done / minutes : 0,
    mbPerSecond: elapsedMs > 0 ? progress.bytes / 1024 / 1024 / (elapsedMs / 1000) : 0,
    etaMs:
      handled > 0 && progress.total > handled && progress.endedAt === null
        ? (elapsedMs / handled) * (progress.total - handled)
        : null,
  };
}
