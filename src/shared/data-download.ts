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

export const MODE_LABELS: Record<DataMode, string> = {
  missing: "Fill gaps",
  refresh: "Refresh stored",
  new: "New games",
};

export const SOURCE_LABELS: Record<DataSource, string> = {
  "sgp-bulk": "SGP bulk",
  "sgp-single": "SGP single",
  "lcu-details": "LCU game details",
  "lcu-timeline": "LCU timeline",
  "match-v5": "Match-V5",
  "match-v5-ids": "Match-V5 old IDs",
};

// The hub's share of the Riot key's limits, leaving room for the app's own requests
export const RIOT_SHARE = 0.8;

export function isRiotSource(source: DataSource): boolean {
  return source === "match-v5" || source === "match-v5-ids";
}

export type DownloadStep = {
  source: DataSource;
  mode: DataMode;
  // Set only by Continue, in the main process (checkSteps drops them): the account to start from
  // and stored games the stopped run already handled
  fromAccount?: number;
  skipIds?: number[];
};

export const MAX_STEPS = 6;

export type DataDownloadOptions = {
  // The first step when there are several
  source: DataSource;
  mode: DataMode;
  // Run one after another over the same accounts; absent means one step from source and mode
  steps?: DownloadStep[];
  scope: AccountScope;
  // Only for the "picked" scope
  puuids?: string[];
  // Narrows the games each account works through; none means all
  filter?: TargetFilter;
};

// A step that fails hands over to the next one, which may reach the games another way.
// A stop ends the run, and so does a failing last step.
export function stepFailureEndsRun(at: {
  aborted: boolean;
  stepIndex: number;
  stepCount: number;
}): boolean {
  return at.aborted || at.stepIndex >= at.stepCount - 1;
}

export function stepsOf(options: DataDownloadOptions): DownloadStep[] {
  return options.steps ?? [{ source: options.source, mode: options.mode }];
}

// Steps as they come from the window: null when anything is malformed. New games only first:
// later steps work from stored games.
export function checkSteps(raw: unknown): DownloadStep[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_STEPS) return null;
  const steps: DownloadStep[] = [];
  for (const [index, entry] of raw.entries()) {
    if (typeof entry !== "object" || entry === null) return null;
    const { source, mode } = entry as Record<string, unknown>;
    if (typeof source !== "string" || !Object.hasOwn(SOURCE_MODES, source)) return null;
    const known = source as DataSource;
    if (!SOURCE_MODES[known].some((allowed) => allowed === mode)) return null;
    if (mode === "new" && index > 0) return null;
    steps.push({ source: known, mode: mode as DataMode });
  }
  return steps;
}

// Where a stopped run stood: step and account are 0-based, doneIds the games that step handled
export type ResumePoint = {
  options: DataDownloadOptions;
  stepIndex: number;
  accountIndex: number;
  doneIds: number[];
};

// The rest of a stopped run. Gap fills need no list of done games: they count again from the
// database. A refresh leaves out what it already handled.
export function continueOptions(point: ResumePoint): DataDownloadOptions {
  const [first, ...rest] = stepsOf(point.options).slice(point.stepIndex);
  const resumed: DownloadStep = {
    source: first.source,
    mode: first.mode,
    fromAccount: point.accountIndex,
  };
  if (first.mode === "refresh") {
    // Stopped again in the same step: what the earlier run did stays left out
    const earlier = point.stepIndex === 0 ? (first.skipIds ?? []) : [];
    resumed.skipIds = [...new Set([...earlier, ...point.doneIds])];
  }
  return {
    ...point.options,
    source: first.source,
    mode: first.mode,
    steps: [resumed, ...rest],
  };
}

// Download targets. from/to are ms, both ends included.
export type TargetFilter = {
  gameIds?: number[];
  from?: number;
  to?: number;
  patch?: string;
  queueId?: number;
};

export type TargetGame = {
  game_id: number;
  game_creation: number;
  queue_id: number;
  game_version: string | null;
};

export const MAX_TARGET_IDS = 5000;

// "16.23.734.1234" → "16.23"
export function patchOf(version: string | null): string | null {
  if (!version) return null;
  const [major, minor] = version.split(".");
  return minor === undefined ? null : `${major}.${minor}`;
}

export function applyTargetFilter<T extends TargetGame>(
  games: T[],
  filter: TargetFilter | undefined,
): T[] {
  if (!filter) return games;
  const ids = filter.gameIds ? new Set(filter.gameIds) : null;
  return games.filter(
    (game) =>
      (!ids || ids.has(game.game_id)) &&
      (filter.from === undefined || game.game_creation >= filter.from) &&
      (filter.to === undefined || game.game_creation <= filter.to) &&
      (filter.patch === undefined || patchOf(game.game_version) === filter.patch) &&
      (filter.queueId === undefined || game.queue_id === filter.queueId),
  );
}

// New games are known only by id until the source lists them
export function onlyIdFilter(filter: TargetFilter | undefined): boolean {
  return (
    !filter ||
    (filter.from === undefined &&
      filter.to === undefined &&
      filter.patch === undefined &&
      filter.queueId === undefined)
  );
}

// Pasted ids: plain numbers or with the platform prefix (EUN1_1234567890), any separator
export function parseGameIds(text: string): { ids: number[]; invalid: string[] } {
  const ids = new Set<number>();
  const invalid: string[] = [];
  for (const part of text.split(/[\s,;]+/)) {
    if (!part) continue;
    const match = /^(?:[a-z0-9]+_)?(\d+)$/i.exec(part);
    const id = match ? Number(match[1]) : NaN;
    if (Number.isSafeInteger(id) && id > 0) ids.add(id);
    else invalid.push(part);
  }
  return { ids: [...ids], invalid };
}

// Targets as they come from the window: null when anything is malformed, unknown keys dropped
export function checkTargetFilter(raw: unknown): TargetFilter | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  const filter: TargetFilter = {};
  const { gameIds, from, to, patch, queueId } = input;
  if (gameIds !== undefined) {
    if (
      !Array.isArray(gameIds) ||
      gameIds.length > MAX_TARGET_IDS ||
      !gameIds.every((id) => Number.isSafeInteger(id) && id > 0)
    )
      return null;
    filter.gameIds = gameIds;
  }
  for (const [key, value] of [
    ["from", from],
    ["to", to],
  ] as const) {
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    filter[key] = value;
  }
  if (filter.from !== undefined && filter.to !== undefined && filter.from > filter.to) return null;
  if (patch !== undefined) {
    if (typeof patch !== "string" || !/^\d+\.\d+$/.test(patch)) return null;
    filter.patch = patch;
  }
  if (queueId !== undefined) {
    if (typeof queueId !== "number" || !Number.isInteger(queueId)) return null;
    filter.queueId = queueId;
  }
  return filter;
}

const localDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA");

// For the log
export function describeFilter(filter: TargetFilter | undefined): string {
  const parts: string[] = [];
  if (filter?.gameIds)
    parts.push(`${filter.gameIds.length} game ${filter.gameIds.length === 1 ? "id" : "ids"}`);
  if (filter?.from !== undefined) parts.push(`from ${localDay(filter.from)}`);
  if (filter?.to !== undefined) parts.push(`to ${localDay(filter.to)}`);
  if (filter?.patch) parts.push(`patch ${filter.patch}`);
  if (filter?.queueId !== undefined) parts.push(`queue ${filter.queueId}`);
  return `targets: ${parts.length ? parts.join(", ") : "all"}`;
}

// Date inputs ("2026-12-01" or "") to local ms: "to" reaches the end of its day
export function dayRange(from: string, to: string): { from?: number; to?: number } {
  const midnight = (day: string) => {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  };
  const range: { from?: number; to?: number } = {};
  if (from) range.from = midnight(from);
  if (to) {
    const end = new Date(midnight(to));
    end.setDate(end.getDate() + 1);
    range.to = end.getTime() - 1;
  }
  return range;
}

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
  // The current step's
  source: DataSource;
  mode: DataMode;
  // 1-based; 0 before the first step
  stepIndex: number;
  stepCount: number;
  step: string;
  account: string | null;
  accountIndex: number;
  accountCount: number;
  done: number;
  skipped: number;
  failed: number;
  total: number;
  // Of the skipped, those set aside without asking a source (Mayhem on Match-V5, games off the
  // service's list): they take no time, so speed and time left leave them out
  skippedAtOnce: number;
  bytes: number;
  startedAt: number;
  endedAt: number | null;
  // End of an SGP or LCU pause after a 429
  waitUntil: number | null;
  cancelled: boolean;
  riot: RiotPacing | null;
  // Each finished or stopped step's own counts, for the report
  stepResults: Array<DownloadStep & { done: number; skipped: number; failed: number }>;
};

// The run's games checked again at its end, as the scanner counts gaps. label: the scanner's.
export type DownloadVerify = {
  lines: Array<{ id: string; label: string; before: number | null; after: number }>;
  games: number;
};

export type DataDownloadState = {
  progress: DataDownloadProgress | null;
  rows: DataDownloadRow[];
  // The current or last run's options, as checked; Retry failed starts from them
  options: DataDownloadOptions | null;
  // null until a run has ended
  verify: DownloadVerify | null;
  // The last run was stopped and can go on from there
  canContinue: boolean;
};

// What changed since the last update: the progress, plus rows that are new
export type DataDownloadUpdate = DataDownloadState;

export const MAX_ROWS = 500;

// Games that failed since `since`, once each, in row order
export function failedGameIds(rows: DataDownloadRow[], since: number): number[] {
  const ids: number[] = [];
  for (const row of rows) {
    if (row.result === "failed" && row.at >= since && !ids.includes(row.gameId)) {
      ids.push(row.gameId);
    }
  }
  return ids;
}
export const MAX_LOGS = 1000;

// Appends and drops the oldest past `max`
export function pushCapped<T>(list: T[], items: readonly T[], max: number): void {
  list.push(...items);
  if (list.length > max) list.splice(0, list.length - max);
}

// Progress, speed and time left come from the job engine; only the download speed is the hub's
export function downloadSpeed(progress: DataDownloadProgress, now: number): number {
  const elapsedMs = (progress.endedAt ?? now) - progress.startedAt;
  return elapsedMs > 0 ? progress.bytes / 1024 / 1024 / (elapsedMs / 1000) : 0;
}

// What the engine's bar counts. Games set aside without asking a source take no time, so they
// stay out of progress, speed and time left; they still show as skipped.
export function jobProgress(
  progress: Pick<DataDownloadProgress, "done" | "skipped" | "failed" | "total" | "skippedAtOnce">,
): { done: number; total: number } {
  const handled = progress.done + progress.skipped + progress.failed;
  return { done: handled - progress.skippedAtOnce, total: progress.total - progress.skippedAtOnce };
}

// Riot API requests one game takes: Fill gaps also asks for the timeline
export function riotRequestsPerGame(mode: DataMode): number {
  return mode === "missing" ? 2 : 1;
}

// Games per minute the paced Riot limits allow in the long run: the tightest window decides
export function riotGamesPerMinute(
  windows: ReadonlyArray<{ max: number; windowMs: number }>,
  mode: DataMode,
): number {
  const requests = Math.min(...windows.map(({ max, windowMs }) => (max * 60_000) / windowMs));
  return requests / riotRequestsPerGame(mode);
}

export type PreflightStatus = "ok" | "warn" | "fail";

export type PreflightCheck = {
  id: "writer" | "client" | "sgp" | "riot" | "accounts" | "backup";
  label: string;
  status: PreflightStatus;
  detail: string;
};

export function preflightBlocks(checks: PreflightCheck[]): boolean {
  return checks.some((check) => check.status === "fail");
}

// games: null when only the source can tell (new games)
export type PlanAccount = {
  account: string;
  games: number | null;
  setAside: number;
  notOnSource: number;
  note: string | null;
};

export type DownloadPlan = {
  accounts: PlanAccount[];
  total: number | null;
  riotMinutes: number | null;
};

// One step's plan in a run of several. Gap fills count what is missing now, so a later step's
// count includes games an earlier step may fill first.
export type StepPlan = DownloadPlan & { step: DownloadStep };

export function planTotals(accounts: PlanAccount[], riotPerMinute: number | null): DownloadPlan {
  const total = accounts.some((a) => a.games === null)
    ? null
    : accounts.reduce((sum, a) => sum + (a.games ?? 0), 0);
  const riotMinutes =
    total !== null && riotPerMinute !== null && riotPerMinute > 0
      ? Math.ceil(total / riotPerMinute)
      : null;
  return { accounts, total, riotMinutes };
}

// The download's targets as typed: kept as text until a run is started from them
export type TargetsInput = {
  ids: string;
  from: string;
  to: string;
  patch: string;
  queueId: number | undefined;
};

export const NO_TARGETS: TargetsInput = {
  ids: "",
  from: "",
  to: "",
  patch: "",
  queueId: undefined,
};

// What the window sends: only filled fields, and for new games only the ids (known only by id)
export function targetsFilter(
  input: TargetsInput,
  idsOnly: boolean,
): { filter: TargetFilter | undefined; invalid: string[]; error: string | null } {
  const { ids, invalid } = parseGameIds(input.ids);
  const filter: TargetFilter = {};
  if (ids.length > 0) filter.gameIds = ids;
  // An entry that is not an id must not leave the filter empty and download everything
  let error: string | null =
    invalid.length > 0
      ? "Fix or remove the entries that are not game ids."
      : ids.length > MAX_TARGET_IDS
        ? `At most ${MAX_TARGET_IDS} game ids.`
        : null;
  if (!idsOnly) {
    Object.assign(filter, dayRange(input.from, input.to));
    if (filter.from !== undefined && filter.to !== undefined && filter.from > filter.to) {
      error = "The start date is after the end date.";
    }
    const patch = input.patch.trim();
    if (patch) {
      if (/^\d+\.\d+$/.test(patch)) filter.patch = patch;
      else error ??= "A patch looks like 16.23.";
    }
    if (input.queueId !== undefined) filter.queueId = input.queueId;
  }
  return { filter: Object.keys(filter).length > 0 ? filter : undefined, invalid, error };
}

const MAX_REPORT_IDS = 50;

function durationText(ms: number): string {
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}

// A run's report to paste anywhere: no player names or ids. Account names become "Account N" in
// the order given; anything as long as a PUUID is cut out. Game ids stay, as in the logs.
export function buildReport(state: DataDownloadState, accountNames: string[]): string {
  const { progress, rows, options, verify } = state;
  if (!progress) return "No download has run in this session.";
  const end = progress.endedAt ?? Date.now();
  const status = progress.cancelled
    ? "Stopped"
    : progress.phase === "error"
      ? "Failed"
      : progress.endedAt
        ? "Done"
        : "Running";
  const runRows = rows.filter((row) => row.at >= progress.startedAt);
  const reasons = new Map<string, number>();
  for (const row of runRows) {
    // Game ids inside a reason would give every game a line of its own
    const reason = row.reason?.replace(/\b\d{8,}\b/g, "(game)");
    if (reason) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  const failed = failedGameIds(rows, progress.startedAt);
  const lines = [
    "Rift Records download report",
    `Started: ${new Date(progress.startedAt).toLocaleString("en-GB")}`,
    `Status: ${status} after ${durationText(end - progress.startedAt)}, ${(progress.bytes / 1024 / 1024).toFixed(1)} MB`,
    `Accounts: ${progress.accountCount}${options ? ` (${options.scope})` : ""}, ${describeFilter(options?.filter)}`,
    `In all: ${progress.done} saved, ${progress.skipped} skipped, ${progress.failed} failed of ${progress.total}`,
    "Steps:",
    ...progress.stepResults.map(
      (step, index) =>
        `${index + 1}. ${SOURCE_LABELS[step.source]} · ${MODE_LABELS[step.mode]}: ` +
        `${step.done} saved, ${step.skipped} skipped, ${step.failed} failed`,
    ),
  ];
  if (reasons.size > 0) {
    lines.push(`Reasons (last ${MAX_ROWS} games):`);
    for (const [reason, count] of [...reasons].sort((a, b) => b[1] - a[1])) {
      lines.push(`${reason} · ${count}`);
    }
  }
  if (verify) {
    lines.push(
      `Verify (${verify.games} games): ` +
        (verify.lines
          .map((l) => `${l.label} ${l.before === null ? "" : `${l.before} → `}${l.after}`)
          .join(", ") || "no gaps"),
    );
  }
  if (failed.length > 0) {
    const shown = failed.slice(-MAX_REPORT_IDS);
    const more = failed.length > shown.length ? ` (last ${shown.length} of ${failed.length})` : "";
    lines.push(`Failed games${more}: ${shown.join(", ")}`);
  }
  let text = lines.join("\n");
  // Longest names first, so one that contains another is replaced whole
  const named = accountNames.map((name, index) => ({ name, label: `Account ${index + 1}` }));
  for (const { name, label } of named.sort((a, b) => b.name.length - a.name.length)) {
    if (name) text = text.split(name).join(label);
  }
  return text.replace(/[A-Za-z0-9_-]{60,}/g, "(id)");
}
