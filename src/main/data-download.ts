import type { BrowserWindow } from "electron";
import * as db from "./db";
import { storeGameFull } from "./db/ingest";
import * as riot from "./riot-api";
import { frameCount, parseTimeline } from "./timeline";
import { planBatches, retryAfterMs } from "../shared/bulk-download";
import {
  MAX_ROWS,
  MODE_LABELS,
  RIOT_SHARE,
  SOURCE_LABELS,
  SOURCE_MODES,
  continueOptions,
  describeFilter,
  isRiotSource,
  stepsOf,
  stepFailureEndsRun,
  onlyIdFilter,
  jobProgress,
  planTotals,
  pushCapped,
  riotGamesPerMinute,
  riotRequestsPerGame,
  type DownloadPlan,
  type DownloadStep,
  type PlanAccount,
  type StepPlan,
  type PreflightCheck,
  type DataDownloadOptions,
  type DataDownloadProgress,
  type DataDownloadRow,
  type DataDownloadState,
  type DataMode,
  type DataSource,
  type DownloadVerify,
  type LogLevel,
  type ResumePoint,
  type RowResult,
  type TargetFilter,
} from "../shared/data-download";
import { jobs } from "./jobs";
import type { JobContext, StartResult } from "./jobs/engine";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM } from "../shared/queues";
import { splitSmartFill, type SmartFillPlan } from "../shared/source-capabilities";
import { verifySummary, type ScanCounts } from "../shared/scan";
import { notifyGamesUpdated } from "./lcu/backfill";
import {
  fetchSgpBatch,
  sleepUnlessAborted,
  storeSgpBatch,
  type SgpSession,
} from "./lcu/bulkDownload";
import {
  fetchGameDetails,
  friendlyErrorMessage,
  getCurrentSummoner,
  isClientConnected,
} from "./lcu/connection";
import { readBackups } from "./backup";
import { checkRiotProxy } from "./diagnostics";
import { writeBlocker } from "./jobs";
import { RIOT_LIMITS, scaleLimits } from "../shared/rate-limit";
import {
  listAccountMatchIds,
  fetchClientTimeline,
  fetchFullMatchData,
  fetchSgpToken,
  resolveSgpHost,
  hostServesSavedAccounts,
  SgpHttpError,
} from "./lcu/historyService";

// The Dev tab's download hub: one source at a time over the saved accounts, run as a job of the
// engine (bar, phases, pause, log in downloads.log), with every game's outcome kept in memory.

// SGP and the LCU publish no limits: one request at a time with a pause
const LOCAL_GAP_MS = 500;
const LIMIT_SOURCE =
  "App setting (src/shared/rate-limit.ts: 20 per 1 s, 100 per 2 min), paced at 80%. " +
  "The proxy does not pass X-App-Rate-Limit on (checked 2026-12-03).";
const MAX_RATE_LIMIT_RETRIES = 5;
// Everything failing at once means the source is down, not the games
const MAX_FAILURE_STREAK = 10;
const NOTIFY_EVERY = 25;
const MATCH_V5_PAGE = 100;
// Same bound as the Riot sync
const MATCH_V5_MAX_IDS = 10_000;
// Match-V5 does not serve Mayhem
const NOT_ON_MATCH_V5 = new Set([...MAYHEM_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM]);

let running = false;
// The engine's job of the current or last run; the engine stops it (jobs:stop)
let jobCtx: JobContext | null = null;
let progress: DataDownloadProgress | null = null;
let lastOptions: DataDownloadOptions | null = null;
let win: BrowserWindow | null = null;
const rows: DataDownloadRow[] = [];
let lastVerify: DownloadVerify | null = null;
// Verify: per account, the stored games counted before the run worked on them, and every game a
// row saved or failed. The gaps before are summed as each account's targets are first listed.
let verifyCounted = new Map<string, Set<number>>();
let verifyTouched = new Map<string, Set<number>>();
let verifyBefore: ScanCounts = {};
// Where the last run stopped, in memory only (decision D3). The connection tells a database
// restored or moved since: then there is nothing to continue.
let resumePoint: (ResumePoint & { connection: unknown }) | null = null;
// Games the current step handled, whatever the result
let stepHandled = new Set<number>();
const changedGames = new Set<number>();

function notifyDownloadedGames() {
  if (changedGames.size === 0) return;
  notifyGamesUpdated(win, [], [...changedGames]);
  changedGames.clear();
}

function canContinue(): boolean {
  return !running && resumePoint !== null && resumePoint.connection === db.getDatabase();
}
let newRows: DataDownloadRow[] = [];
let emitTimer: ReturnType<typeof setTimeout> | null = null;
// Where a Riot step began: its bytes are counted from the API's own total
let riotStepStart = { bytes: 0, received: 0 };

function snapshot(current: DataDownloadProgress): DataDownloadProgress {
  if (!isRiotSource(current.source)) return { ...current };
  const pacing = riot.getRiotPacing();
  if (running) current.bytes = riotStepStart.bytes + pacing.receivedBytes - riotStepStart.received;
  return {
    ...current,
    riot: { windows: pacing.windows, pausedUntil: pacing.pausedUntil, limitSource: LIMIT_SOURCE },
  };
}

export function getDataDownloadState(): DataDownloadState {
  return {
    progress: progress && snapshot(progress),
    rows: [...rows],
    options: lastOptions,
    verify: lastVerify,
    canContinue: canContinue(),
  };
}

// The runners keep counting in `current`; this hands the counts on to the engine's job
function relay(current: DataDownloadProgress, ctx: JobContext): void {
  // One phase per step and account
  const phaseIndex =
    Math.max(0, current.stepIndex - 1) * current.accountCount +
    Math.max(0, current.accountIndex - 1);
  if (current.accountIndex > 0) ctx.phase(phaseIndex, current.step);
  else ctx.step(current.step);
  const { done, total } = jobProgress(current);
  // Under the Riot limits the run mostly waits for a slot, so the time left follows the limits
  const requests = (total - done) * riotRequestsPerGame(current.mode);
  const paced = running && isRiotSource(current.source) && requests > 0;
  ctx.progress({ done, total, finishAt: paced ? riot.riotFinishAt(requests) : null });
  ctx.counter("saved", "Saved", current.done);
  ctx.counter("skipped", "Skipped", current.skipped);
  ctx.counter("failed", "Failed", current.failed);
  ctx.waitUntil(current.waitUntil);
}

function flush(): void {
  emitTimer = null;
  if (!progress) return;
  if (jobCtx) relay(progress, jobCtx);
  const update: DataDownloadState = {
    progress: snapshot(progress),
    rows: newRows,
    options: lastOptions,
    verify: lastVerify,
    canContinue: canContinue(),
  };
  newRows = [];
  if (win && !win.isDestroyed()) win.webContents.send("data-download:update", update);
}

function emitSoon(): void {
  emitTimer ??= setTimeout(flush, 150);
}

// Into the engine's log and downloads.log, where logLine strips tokens and player ids
function log(level: LogLevel, text: string): void {
  jobCtx?.log(level, text);
}

type Account = {
  puuid: string;
  name: string;
  gameName: string | null;
  tagLine: string | null;
  platform: string | null;
};

type Run = {
  current: DataDownloadProgress;
  ctx: JobContext;
  signal: AbortSignal;
  mode: DataMode;
  account: Account;
  filter: TargetFilter | undefined;
  // Stored games a stopped run already handled in this step
  skip: Set<number> | null;
};

function addRow(
  run: Run,
  gameId: number,
  queueId: number | null,
  result: RowResult,
  added: string,
  reason: string | null = null,
): void {
  const row = {
    at: Date.now(),
    gameId,
    queueId,
    account: run.account.name,
    source: run.current.source,
    result,
    added,
    reason,
  };
  pushCapped(rows, [row], MAX_ROWS);
  newRows.push(row);
  stepHandled.add(gameId);
  if (result !== "skipped") idsOf(verifyTouched, run.account.puuid).add(gameId);
  if (result === "saved") changedGames.add(gameId);
  emitSoon();
}

function errorText(err: unknown): string {
  if (err instanceof riot.RiotApiError) return riot.friendlyRiotError(err, "match");
  if (err instanceof SgpHttpError) return err.message;
  return friendlyErrorMessage(err);
}

function accountStep(run: Run): string {
  const { current } = run;
  const of = current.accountCount > 1 ? ` (${current.accountIndex}/${current.accountCount})` : "";
  const step = current.stepCount > 1 ? `Step ${current.stepIndex} of ${current.stepCount} · ` : "";
  return `${step}${SOURCE_LABELS[current.source]} · ${run.account.name}${of}`;
}

// Only accounts that have been signed in to this program: never other players
async function resolveAccounts(options: DataDownloadOptions): Promise<Account[]> {
  const saved = db.listSavedSummoners();
  let puuids: string[];
  if (options.scope === "current") {
    const current = await getCurrentSummoner().catch((err: unknown) => {
      throw new Error(`No signed-in account: ${friendlyErrorMessage(err)}`);
    });
    puuids = [current.puuid];
  } else {
    const withGames = saved.filter((account) => account.games > 0).map((a) => a.puuid);
    puuids =
      options.scope === "all"
        ? withGames
        : withGames.filter((puuid) => options.puuids?.includes(puuid));
  }
  return puuids.flatMap((puuid) => {
    const snapshot = db.getAccountSnapshot(puuid);
    if (!snapshot || !saved.some((account) => account.puuid === puuid)) return [];
    return [
      {
        puuid,
        name: snapshot.gameName ? `${snapshot.gameName}#${snapshot.tagLine ?? ""}` : "(no name)",
        gameName: snapshot.gameName,
        tagLine: snapshot.tagLine,
        platform: snapshot.platform,
      },
    ];
  });
}

type Outcome = { added: string; queueId?: number | null } | { skipped: string };
type GameRef = { gameId: number; queueId: number | null };

// One game after another; a 429 from the history service waits and asks again
async function runGames(
  run: Run,
  games: GameRef[],
  gapMs: number,
  work: (game: GameRef) => Promise<Outcome>,
): Promise<void> {
  const { current, signal } = run;
  current.phase = "downloading";
  current.total += games.length;
  let streak = 0;
  let saved = 0;
  for (const [index, game] of games.entries()) {
    await run.ctx.checkpoint();
    current.step = `${accountStep(run)} · game ${index + 1} of ${games.length} (${game.gameId})`;
    emitSoon();
    for (let attempt = 0; ; attempt++) {
      try {
        const outcome = await work(game);
        if ("skipped" in outcome) {
          current.skipped++;
          addRow(run, game.gameId, game.queueId, "skipped", "", outcome.skipped);
        } else {
          current.done++;
          saved++;
          addRow(run, game.gameId, outcome.queueId ?? game.queueId, "saved", outcome.added);
          if (saved % NOTIFY_EVERY === 0) notifyDownloadedGames();
        }
        streak = 0;
      } catch (err) {
        if (signal.aborted) return;
        if (err instanceof SgpHttpError && err.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
          // The single-game call does not hand the response over, so Retry-After is not known
          const wait = retryAfterMs(null);
          current.waitUntil = Date.now() + wait;
          log("warn", `429 from the match history service, waiting ${wait / 1000}s`);
          await sleepUnlessAborted(wait, signal);
          current.waitUntil = null;
          // A stop during the wait must not ask for the game once more
          if (signal.aborted) return;
          continue;
        }
        // Only the history server's answer sets a game aside: a source without it, such as a
        // client with no timeline, must not stop another one from being asked
        if (notFound(err) && !(err instanceof SgpHttpError)) {
          current.skipped++;
          addRow(run, game.gameId, game.queueId, "skipped", "", `Not there: ${errorText(err)}`);
          streak = 0;
          break;
        }
        if (notFound(err)) {
          current.skipped++;
          // Set aside so later gap fills don't ask again; Refresh stored still includes it
          const setAside = hostServesSavedAccounts();
          if (setAside) db.markIgnoredGame(game.gameId);
          addRow(
            run,
            game.gameId,
            game.queueId,
            "skipped",
            "",
            `${setAside ? "Not there, set aside" : "Not found on this shard"}: ${errorText(err)}`,
          );
          streak = 0;
          break;
        }
        const reason = errorText(err);
        current.failed++;
        addRow(run, game.gameId, game.queueId, "failed", "", reason);
        if (++streak >= MAX_FAILURE_STREAK) {
          throw new Error(`Stopped after ${streak} failures in a row. Last: ${reason}`);
        }
      }
      break;
    }
    if (gapMs > 0) await sleepUnlessAborted(gapMs, signal);
  }
}

const sgpSessions = new Map<string, SgpSession>();

async function sgp({ puuid, platform }: Account): Promise<SgpSession> {
  const last = sgpSessions.get(puuid);
  // The token lives an hour, so each listing asks again; the last one serves if the client has closed
  const token = await fetchSgpToken().catch((err: unknown) => {
    if (!last) throw err;
    return last.token;
  });
  const session = { token, host: await resolveSgpHost(puuid, token, platform) };
  sgpSessions.set(puuid, session);
  return session;
}

async function sgpAccountIds(account: Account): Promise<number[]> {
  const session = await sgp(account);
  const { ids, truncated } = await listAccountMatchIds(
    account.puuid,
    session.token,
    account.platform,
    () => false,
  );
  if (truncated) throw new Error("The match history list reached its cap before the end");
  return ids;
}

// Listed ids the database lacks and no source has answered it does not have: what New games
// downloads, and what Check and plan counts for it
function unstoredIds(ids: number[]): number[] {
  const known = db.getAllKnownGameIds();
  const ignored = db.getIgnoredGameIds();
  return ids.filter((id) => !known.has(id) && !ignored.has(id));
}

async function sgpIds(run: Run): Promise<number[]> {
  run.current.phase = "preparing";
  run.current.step = `${accountStep(run)} · listing games on the match history service`;
  emitSoon();
  const ids = await sgpAccountIds(run.account);
  log("info", `${run.account.name}: the match history service lists ${ids.length} games`);
  return ids;
}

function toRefs(games: Array<{ game_id: number; queue_id: number }>): GameRef[] {
  return games.map((game) => ({ gameId: game.game_id, queueId: game.queue_id }));
}

function idsOf(map: Map<string, Set<number>>, puuid: string): Set<number> {
  let ids = map.get(puuid);
  if (!ids) map.set(puuid, (ids = new Set()));
  return ids;
}

// Gaps of the games before the run works on them, once per game across steps
function countBefore(puuid: string, gameIds: number[]): void {
  const counted = idsOf(verifyCounted, puuid);
  const fresh = gameIds.filter((id) => !counted.has(id));
  if (fresh.length === 0) return;
  for (const id of fresh) counted.add(id);
  for (const [id, n] of Object.entries(db.countMissing({ puuid, gameIds: fresh }))) {
    verifyBefore[id] = (verifyBefore[id] ?? 0) + n;
  }
}

// The run's games checked again: those counted before and those it brought in. Games a step
// skipped stay in both counts, so before → after shows only what the run changed.
function verifyRun(hadNewGames: boolean): DownloadVerify {
  const after: ScanCounts = {};
  let games = 0;
  for (const puuid of new Set([...verifyCounted.keys(), ...verifyTouched.keys()])) {
    const ids = [...new Set([...idsOf(verifyCounted, puuid), ...idsOf(verifyTouched, puuid)])];
    games += ids.length;
    for (const [id, n] of Object.entries(db.countMissing({ puuid, gameIds: ids }))) {
      after[id] = (after[id] ?? 0) + n;
    }
  }
  // New games were not stored before the run: there is no before to show
  const lines = verifySummary(hadNewGames ? null : verifyBefore, after).map((line) => ({
    ...line,
    label: db.checkLabel(line.id),
  }));
  return { lines, games };
}

// The run's stored games, saying in the log why some are left out
function storedTargets(run: Run): GameRef[] {
  const listed = db.listDownloadTargets(
    run.account.puuid,
    run.current.source,
    run.mode,
    run.filter,
  );
  const { setAside } = listed;
  const games = run.skip ? listed.games.filter((g) => !run.skip?.has(g.game_id)) : listed.games;
  if (setAside.length > 0)
    log("info", `${run.account.name}: ${setAside.length} games set aside earlier`);
  if (run.filter && games.length === 0)
    log("info", `${run.account.name}: 0 games match the targets`);
  countBefore(
    run.account.puuid,
    games.map((game) => game.game_id),
  );
  return toRefs(games);
}

// New games are known only by id: the targets can only pick ids
function narrowIds(run: Run, ids: number[]): number[] {
  const wanted = run.filter?.gameIds;
  if (!wanted) return ids;
  const set = new Set(wanted);
  const kept = ids.filter((id) => set.has(id));
  if (kept.length === 0) log("info", `${run.account.name}: 0 games match the targets`);
  return kept;
}

async function runSgpBulk(run: Run): Promise<void> {
  const { current, signal } = run;
  const targets = storedTargets(run);
  // Listing takes a few requests per account: none when there is nothing to do
  if (targets.length === 0) return;
  const ids = await sgpIds(run);
  const listed = new Set(ids);
  const wanted = new Set(targets.filter((g) => listed.has(g.gameId)).map((g) => g.gameId));
  const unlisted = targets.filter((g) => !wanted.has(g.gameId));
  current.total += targets.length;
  current.skipped += unlisted.length;
  current.skippedAtOnce += unlisted.length;
  if (unlisted.length > 0) {
    log(
      "info",
      `${run.account.name}: ${unlisted.length} stored games are not on the service's list`,
    );
  }
  // Listed so the queues and ids show why: the list is not only cut at 1000 games
  for (const game of unlisted) {
    addRow(
      run,
      game.gameId,
      game.queueId,
      "skipped",
      "",
      "Not on the service's list for this account",
    );
  }
  const queueOf = new Map(targets.map((g) => [g.gameId, g.queueId]));
  current.phase = "downloading";
  let saved = 0;
  const fetchListed = async (ids: number[], wanted: Set<number>): Promise<number[]> => {
    const missing: number[] = [];
    for (const batch of planBatches(ids, wanted)) {
      await run.ctx.checkpoint();
      const from = batch.startIndex + 1;
      const to = batch.startIndex + batch.count;
      current.step = `${accountStep(run)} · games ${from}–${to} of ${ids.length}`;
      emitSoon();
      const onWait = (until: number | null) => {
        current.waitUntil = until;
        if (until) log("warn", `429 from the match history service, waiting until it clears`);
        emitSoon();
      };
      const session = await sgp(run.account);
      const summaries = await fetchSgpBatch(
        session,
        run.account.puuid,
        "SUMMARY",
        batch,
        onWait,
        signal,
      );
      await sleepUnlessAborted(LOCAL_GAP_MS, signal);
      const details = await fetchSgpBatch(
        session,
        run.account.puuid,
        "DETAILS",
        batch,
        onWait,
        signal,
      );
      if (signal.aborted) return missing;
      current.bytes += summaries.bytes + details.bytes;
      const inBatch = ids.slice(batch.startIndex, batch.startIndex + batch.count);
      const stored = storeSgpBatch(summaries.games, details.games, wanted);
      const got = new Set(stored.map((game) => game.gameId));
      for (const game of stored) {
        const added = game.timelineFrames
          ? `summary + timeline (${game.timelineFrames} frames)`
          : "summary (no timeline)";
        addRow(run, game.gameId, game.queueId, "saved", added);
      }
      for (const id of inBatch) {
        if (wanted.has(id) && !got.has(id)) missing.push(id);
      }
      current.done += stored.length;
      saved += stored.length;
      log("info", `${run.account.name}: games ${from}–${to}, ${stored.length} saved`);
      if (saved >= NOTIFY_EVERY) {
        saved = 0;
        notifyDownloadedGames();
      }
      await sleepUnlessAborted(LOCAL_GAP_MS, signal);
    }
    return missing;
  };

  let missing = await fetchListed(ids, wanted);
  if (missing.length > 0 && !signal.aborted) {
    // A game played during the run shifts the list by a place: ask once more by the new positions
    const again = await sgpIds(run);
    current.phase = "downloading";
    const left = new Set(missing);
    const moved = await fetchListed(again, left);
    const relisted = new Set(again);
    missing = [...moved, ...missing.filter((id) => !relisted.has(id))];
  }
  for (const id of missing) {
    current.failed++;
    addRow(run, id, queueOf.get(id) ?? null, "failed", "", "Not in the service's answer");
  }
}

async function runSgpSingle(run: Run): Promise<void> {
  await runGames(run, storedTargets(run), LOCAL_GAP_MS, async ({ gameId }) => {
    await fetchFullMatchData(gameId, run.account, () => changedGames.add(gameId));
    return { added: "summary + timeline" };
  });
}

async function runLcuDetails(run: Run): Promise<void> {
  const ids = await sgpIds(run);
  const pending = narrowIds(run, unstoredIds(ids));
  log("info", `${run.account.name}: ${pending.length} listed games are not stored`);
  const owner = { gameName: run.account.gameName, tagLine: run.account.tagLine };
  await runGames(
    run,
    pending.map((gameId) => ({ gameId, queueId: null })),
    LOCAL_GAP_MS,
    async ({ gameId }) => {
      const game = await fetchGameDetails(gameId);
      if (game?.gameId !== gameId) throw new Error("The client returned another match");
      const queueId = Number(game?.queueId);
      const result = storeGameFull(game, run.account.puuid, "lcu", false, owner);
      if (result === "no-owner-row") throw new Error("The match does not identify this account");
      return result === "inserted"
        ? { added: "new game", queueId: Number.isFinite(queueId) ? queueId : null }
        : { skipped: "Already stored" };
    },
  );
}

async function runLcuTimeline(run: Run): Promise<void> {
  await runGames(run, storedTargets(run), LOCAL_GAP_MS, async ({ gameId }) => {
    const frames = await fetchClientTimeline(gameId);
    return { added: `timeline (${frames} frames)` };
  });
}

// The source answered that it does not have the game: a fact about the game, not a failure.
// The League client's errors carry the status only in the message.
function notFound(err: unknown): boolean {
  if (err instanceof riot.RiotApiError || err instanceof SgpHttpError) return err.status === 404;
  return err instanceof Error && err.message.startsWith("LCU request failed: 404");
}

async function runMatchV5(run: Run, deep: boolean): Promise<void> {
  const { account, current, signal } = run;
  // Stored games first: an account with nothing to do needs no lookup on Riot's servers
  const all = run.mode === "new" ? [] : storedTargets(run);
  if (run.mode !== "new" && all.length === 0) return;
  const platform = account.platform;
  if (!platform || !account.gameName || !account.tagLine) {
    // One such account must not end the run, which may have more accounts and steps
    log("warn", `${account.name} has no Riot ID or server stored, skipped: sign in with it once`);
    return;
  }
  current.phase = "preparing";
  current.step = `${accountStep(run)} · looking up the account on Riot's servers`;
  emitSoon();
  // The API knows the account under its own id
  const { puuid } = await riot.accountByRiotId(
    riot.regionalRoute(platform),
    platform,
    account.gameName,
    account.tagLine,
    undefined,
    signal,
  );
  const normalize = (payload: unknown, gameId: number) =>
    riot.normalizeMatchPayload(payload, gameId, puuid, account.puuid);

  if (run.mode !== "new") {
    const games = all.filter((game) => !NOT_ON_MATCH_V5.has(game.queueId ?? -1));
    if (games.length < all.length) {
      current.total += all.length - games.length;
      current.skipped += all.length - games.length;
      current.skippedAtOnce += all.length - games.length;
      log("info", `${account.name}: ${all.length - games.length} Mayhem games skipped`);
    }
    await runGames(run, games, 0, async ({ gameId }) => {
      const payload = await riot.fetchMatchV5(gameId, platform, signal);
      db.saveGameExtra(gameId, "match_v5", payload);
      db.refreshParticipantTelemetry(normalize(payload, gameId));
      changedGames.add(gameId);
      if (run.mode === "refresh") return { added: "summary" };
      const timeline = await riot
        .fetchMatchTimeline(gameId, platform, signal)
        .catch((err: unknown) => {
          if (notFound(err)) return null;
          throw err;
        });
      if (timeline === null) return { added: "summary (no timeline on Match-V5)" };
      const parsed = parseTimeline(timeline);
      if (parsed.frames.length === 0) return { added: "summary (empty timeline)" };
      db.insertTimeline(gameId, parsed, timeline);
      return { added: `summary + timeline (${frameCount(parsed)} frames)` };
    });
    return;
  }

  const known = db.getAllKnownGameIds();
  const ignored = db.getIgnoredGameIds();
  const ids: number[] = [];
  const wanted = run.filter?.gameIds;
  const listed = new Set<number>();
  for (let start = 0; start < MATCH_V5_MAX_IDS; start += MATCH_V5_PAGE) {
    await run.ctx.checkpoint();
    current.step = `${accountStep(run)} · listing Match-V5 ids (${ids.length} so far)`;
    emitSoon();
    const page = await riot.fetchMatchIdsPage(puuid, platform, start, MATCH_V5_PAGE, signal);
    ids.push(...page);
    for (const id of page) listed.add(id);
    if (page.length < MATCH_V5_PAGE) break;
    // The quick run stops at the first page holding nothing new
    if (!deep && page.every((id) => known.has(id))) break;
    // Target ids (Retry failed) need the list only until all of them have shown up
    if (wanted && wanted.every((id) => listed.has(id))) break;
  }
  const pending = narrowIds(
    run,
    ids.filter((id) => !known.has(id) && !ignored.has(id)),
  );
  log("info", `${account.name}: Match-V5 lists ${ids.length} games, ${pending.length} not stored`);
  if (deep) {
    // What Match-V5 reaches that the history service no longer lists
    try {
      const listed = new Set(await sgpIds(run));
      const beyond = ids.filter((id) => !listed.has(id));
      log(
        "info",
        `${account.name}: ${beyond.length} of them are not on the history service's list, ` +
          `${beyond.filter((id) => !known.has(id)).length} of those not stored`,
      );
    } catch (err) {
      log("warn", `Could not compare with the history service: ${errorText(err)}`);
    }
  }
  await runGames(
    run,
    pending.map((gameId) => ({ gameId, queueId: null })),
    0,
    async ({ gameId }) => {
      const normalized = normalize(await riot.fetchMatchV5(gameId, platform, signal), gameId);
      const result = storeGameFull(normalized, account.puuid, "riot-sync");
      if (result === "no-owner-row") throw new Error("The match does not identify this account");
      return result === "inserted"
        ? { added: "new game", queueId: normalized.queueId }
        : { skipped: "Already stored" };
    },
  );
}

const RUNNERS: Record<DataSource, (run: Run) => Promise<void>> = {
  "sgp-bulk": runSgpBulk,
  "sgp-single": runSgpSingle,
  "lcu-details": runLcuDetails,
  "lcu-timeline": runLcuTimeline,
  "match-v5": (run) => runMatchV5(run, false),
  "match-v5-ids": (run) => runMatchV5(run, true),
};

// Checks what the window sent, before the backup question; the run goes on in the background
export function checkDataDownload(
  options: DataDownloadOptions,
): "unsupported" | "unsupported-filter" | null {
  const steps = stepsOf(options);
  if (steps.some((step) => !SOURCE_MODES[step.source]?.includes(step.mode))) return "unsupported";
  return steps.some((step) => step.mode === "new") && !onlyIdFilter(options.filter)
    ? "unsupported-filter"
    : null;
}

const stepLabel = (step: DownloadStep) =>
  `${SOURCE_LABELS[step.source]} · ${MODE_LABELS[step.mode]}`;

// The engine checks again, since something may have started while the backup question was open
export function startDataDownload(
  options: DataDownloadOptions,
  window: BrowserWindow | null,
): StartResult {
  const label = stepsOf(options).map(stepLabel).join(" → ");
  const started = jobs.start({
    kind: "download",
    title: label,
    phases: [],
    writes: true,
    logFile: "downloads",
    run: (ctx) => runDownload(options, ctx),
  });
  if (started.started) {
    win = window;
    lastOptions = options;
    resumePoint = null;
  }
  return started;
}

// The rest of the stopped run, or null when there is nothing to continue
export function continuePoint(): DataDownloadOptions | null {
  return canContinue() && resumePoint ? continueOptions(resumePoint) : null;
}

async function runDownload(options: DataDownloadOptions, ctx: JobContext): Promise<void> {
  running = true;
  jobCtx = ctx;
  sgpSessions.clear();
  const { signal } = ctx;
  const steps = stepsOf(options);
  const current: DataDownloadProgress = {
    phase: "preparing",
    source: steps[0].source,
    mode: steps[0].mode,
    stepIndex: 0,
    stepCount: steps.length,
    step: "Finding the accounts",
    account: null,
    accountIndex: 0,
    accountCount: 0,
    done: 0,
    skipped: 0,
    failed: 0,
    total: 0,
    skippedAtOnce: 0,
    bytes: 0,
    startedAt: Date.now(),
    endedAt: null,
    waitUntil: null,
    cancelled: false,
    riot: null,
    stepResults: [],
  };
  progress = current;
  // Bytes the app's other Riot requests received before this run are not the run's
  riotStepStart = { bytes: 0, received: riot.getRiotPacing().receivedBytes };
  lastVerify = null;
  verifyCounted = new Map();
  verifyTouched = new Map();
  verifyBefore = {};
  // The rate windows empty out between requests, so the panel is refreshed while running
  const heartbeat = setInterval(emitSoon, 1_000);
  log(
    "info",
    `Started: ${steps.map(stepLabel).join(" → ")}, ${options.scope}, ` +
      describeFilter(options.filter),
  );
  try {
    const accounts = await resolveAccounts(options);
    if (accounts.length === 0) throw new Error("No saved account to download for");
    current.accountCount = accounts.length;
    ctx.setPhases(
      steps.flatMap((step, stepIndex) =>
        accounts.map((account, index) => ({
          id: `step-${stepIndex}-account-${index}`,
          label: `${SOURCE_LABELS[step.source]} · ${account.name}`,
        })),
      ),
    );
    for (const [stepIndex, step] of steps.entries()) {
      current.stepIndex = stepIndex + 1;
      current.source = step.source;
      current.mode = step.mode;
      current.accountIndex = 0;
      stepHandled = new Set();
      const skip = step.skipIds ? new Set(step.skipIds) : null;
      const before = { done: current.done, skipped: current.skipped, failed: current.failed };
      if (steps.length > 1)
        log("info", `Step ${stepIndex + 1} of ${steps.length}: ${stepLabel(step)}`);
      // Riot pacing only while a Riot step runs
      const riotStep = isRiotSource(step.source);
      if (riotStep) {
        riot.setRiotPacing(RIOT_SHARE);
        riotStepStart = { bytes: current.bytes, received: riot.getRiotPacing().receivedBytes };
      }
      try {
        for (const [index, account] of accounts.entries()) {
          // Continue starts where the stopped run stood
          if (index < (step.fromAccount ?? 0)) continue;
          await ctx.checkpoint();
          current.accountIndex = index + 1;
          current.account = account.name;
          await RUNNERS[step.source]({
            current,
            ctx,
            signal,
            mode: step.mode,
            account,
            filter: options.filter,
            skip,
          });
        }
      } catch (err) {
        if (stepFailureEndsRun({ aborted: signal.aborted, stepIndex, stepCount: steps.length }))
          throw err;
        log("error", `Step ${stepIndex + 1} stopped: ${errorText(err)}`);
      } finally {
        current.stepResults.push({
          source: step.source,
          mode: step.mode,
          done: current.done - before.done,
          skipped: current.skipped - before.skipped,
          failed: current.failed - before.failed,
        });
        if (riotStep) {
          current.bytes = snapshot(current).bytes;
          riot.setRiotPacing(null);
        }
      }
      // Open views show what each step brought in
      notifyDownloadedGames();
    }
    current.phase = "done";
  } catch (err) {
    // After a stop the engine ends the job as stopped; otherwise it logs the error once
    if (!signal.aborted) current.phase = "error";
    throw err;
  } finally {
    clearInterval(heartbeat);
    // Also after a stop or an error, for what the run got to
    try {
      const verify = verifyRun(steps.some((step) => step.mode === "new"));
      // A run that never reached a game has nothing to show
      lastVerify = verify.games > 0 ? verify : null;
      const text = verify.lines
        .map(
          (line) => `${line.label} ${line.before === null ? "" : `${line.before} → `}${line.after}`,
        )
        .join(", ");
      log("info", `Verify (${verify.games} games): ${text || "no gaps"}`);
    } catch (err) {
      // Only a read: the run's own result stands
      log("warn", `Verify failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    current.cancelled = signal.aborted;
    resumePoint = current.cancelled
      ? {
          options,
          stepIndex: Math.max(0, current.stepIndex - 1),
          // Stopped before its first account: keep the account a Continue started from
          accountIndex: Math.max(
            stepsOf(options)[Math.max(0, current.stepIndex - 1)]?.fromAccount ?? 0,
            current.accountIndex - 1,
          ),
          doneIds: [...stepHandled],
          connection: db.getDatabase(),
        }
      : null;
    current.waitUntil = null;
    current.endedAt = Date.now();
    current.step = current.cancelled ? "Stopped" : current.phase === "error" ? "Failed" : "Done";
    running = false;
    log(
      current.phase === "error" ? "warn" : "info",
      `${current.step}: ${current.done} saved, ${current.skipped} skipped, ` +
        `${current.failed} failed of ${current.total}`,
    );
    flush();
    notifyDownloadedGames();
  }
}

// What a run would work through, step by step, from the database only: no source is asked
export async function planDataDownload(options: DataDownloadOptions): Promise<StepPlan[]> {
  const accounts = await resolveAccounts(options);
  const plans: StepPlan[] = [];
  for (const step of stepsOf(options)) {
    const plan =
      step.source === "lcu-details"
        ? planTotals(await listUnstored(accounts, options.filter), null)
        : planStep(step, accounts, options.filter);
    plans.push({ ...plan, step });
  }
  return plans;
}

// New games from the client: each account's list on the match history service minus what is
// stored, read only (needs the client, a few seconds per account)
async function listUnstored(
  accounts: Account[],
  filter: TargetFilter | undefined,
): Promise<PlanAccount[]> {
  const plan: PlanAccount[] = [];
  for (const account of accounts) {
    try {
      const ids = await sgpAccountIds(account);
      const wanted = filter?.gameIds ? new Set(filter.gameIds) : null;
      const pending = unstoredIds(ids).filter((id) => !wanted || wanted.has(id));
      plan.push({
        account: account.name,
        games: pending.length,
        setAside: 0,
        notOnSource: 0,
        note: `${ids.length} games on the service's list`,
      });
    } catch (err) {
      // One account the service cannot list leaves its count unknown, the others still count
      plan.push({
        account: account.name,
        games: null,
        setAside: 0,
        notOnSource: 0,
        note: `Could not list the games: ${errorText(err)}`,
      });
    }
  }
  return plan;
}

function planStep(
  { source, mode }: DownloadStep,
  accounts: Account[],
  filter: TargetFilter | undefined,
): DownloadPlan {
  const plan: PlanAccount[] = accounts.map((account) => {
    if (mode === "new") {
      return {
        account: account.name,
        games: null,
        setAside: 0,
        notOnSource: 0,
        note: "Known after listing the games on the source",
      };
    }
    const { games, setAside } = db.listDownloadTargets(account.puuid, source, mode, filter);
    const notOnSource = isRiotSource(source)
      ? games.filter((game) => NOT_ON_MATCH_V5.has(game.queue_id)).length
      : 0;
    return {
      account: account.name,
      games: games.length - notOnSource,
      setAside: setAside.length,
      notOnSource,
      note: source === "sgp-bulk" ? "Games not on the service's list show up when it runs" : null,
    };
  });
  const perMinute = isRiotSource(source)
    ? riotGamesPerMinute(scaleLimits(RIOT_LIMITS, RIOT_SHARE), mode)
    : null;
  return planTotals(plan, perMinute);
}

// Which source a smart fill would reach each missing game with: the database plus the history
// service's list of each account that has gaps (read only, needs the client)
export async function planSmartFill(
  options: DataDownloadOptions,
  onProgress: (text: string) => void,
): Promise<SmartFillPlan> {
  const accounts = await resolveAccounts(options);
  const sum: SmartFillPlan = { bySource: [], unrecoverable: [], total: 0 };
  for (const [index, account] of accounts.entries()) {
    // The steps' own target lists: the service's gaps, then the client's missing timelines
    const service = db.listDownloadTargets(account.puuid, "sgp-single", "missing", options.filter);
    const client = db.listDownloadTargets(account.puuid, "lcu-timeline", "missing", options.filter);
    const games = new Map([...client.games, ...service.games].map((g) => [g.game_id, g]));
    const setAside = new Set([...service.setAside, ...client.setAside]).size;
    let listed = new Set<number>();
    if (service.games.length > 0) {
      onProgress(`Listing games on the service · ${index + 1}/${accounts.length}`);
      listed = new Set(await sgpAccountIds(account));
    }
    const plan = splitSmartFill([...games.values()], listed, setAside);
    sum.total += plan.total;
    for (const line of plan.bySource) {
      const into = sum.bySource.find((s) => s.source === line.source);
      if (into) {
        into.games += line.games;
        into.fallback += line.fallback;
      } else sum.bySource.push({ ...line });
    }
    for (const line of plan.unrecoverable) {
      const into = sum.unrecoverable.find((u) => u.reason === line.reason);
      if (into) into.games += line.games;
      else sum.unrecoverable.push({ ...line });
    }
  }
  return sum;
}

function agoText(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

// What must hold before a run starts; checks the source does not need are left out
export async function runPreflight(options: DataDownloadOptions): Promise<PreflightCheck[]> {
  const checks: PreflightCheck[] = [];
  const add = async (
    id: PreflightCheck["id"],
    label: string,
    test: () => Promise<Omit<PreflightCheck, "id" | "label">>,
  ) => {
    try {
      checks.push({ id, label, ...(await test()) });
    } catch (err) {
      checks.push({ id, label, status: "fail", detail: errorText(err) });
    }
  };
  const sources = stepsOf(options).map((step) => step.source);
  const riotSource = sources.some(isRiotSource);
  // One check for all steps: the client is needed when any step needs it
  const needsClient = options.scope === "current" || !sources.every(isRiotSource);
  // Only Match-V5 old IDs can do without the service (it only compares with its list)
  const needsSgp = sources.some((s) => s.startsWith("sgp-") || s === "lcu-details");
  const usesSgp = needsSgp || sources.includes("match-v5-ids");

  await add("writer", "Database", async () => {
    const by = writeBlocker();
    return by
      ? { status: "fail", detail: `${by} is running` }
      : { status: "ok", detail: "Nothing else is writing" };
  });
  await add("client", "League client", async () => {
    if (!isClientConnected()) {
      return needsClient
        ? { status: "fail", detail: "League client is not connected" }
        : { status: "warn", detail: "League client is not connected; not needed for this run" };
    }
    try {
      await getCurrentSummoner();
    } catch (err) {
      if (needsClient) throw err;
      return { status: "warn", detail: `Not needed for this run: ${errorText(err)}` };
    }
    return { status: "ok", detail: "Connected" };
  });
  if (usesSgp) {
    await add("sgp", "Match history service", async () => {
      try {
        await fetchSgpToken();
        return { status: "ok", detail: "Signed in" };
      } catch (err) {
        if (needsSgp) throw err;
        return {
          status: "warn",
          detail: `Comparing with the service's list will be skipped: ${errorText(err)}`,
        };
      }
    });
  }
  if (riotSource) {
    await add("riot", "Riot API", async () => {
      const result = await checkRiotProxy();
      if (result === "Working") return { status: "ok", detail: "Working" };
      // The run paces itself and waits out a 429
      if (result === "Rate limited") {
        return { status: "warn", detail: "Rate limited: the run waits for the limits" };
      }
      return { status: "fail", detail: result };
    });
  }
  await add("accounts", "Accounts", async () => {
    const accounts = await resolveAccounts(options);
    if (accounts.length === 0)
      return { status: "fail", detail: "No saved account to download for" };
    const noId = riotSource
      ? accounts.filter((a) => !a.platform || !a.gameName || !a.tagLine).length
      : 0;
    return noId > 0
      ? {
          status: "warn",
          detail: `${noId} of ${accounts.length} accounts have no Riot ID or server stored`,
        }
      : {
          status: "ok",
          detail: `${accounts.length} ${accounts.length === 1 ? "account" : "accounts"}`,
        };
  });
  await add("backup", "Backup", async () => {
    // Names only: listBackups opens every uncompressed snapshot to count its games
    const last = readBackups()[0]?.created;
    return last === undefined
      ? { status: "warn", detail: "No backup yet" }
      : { status: "ok", detail: `Last backup ${agoText(Date.now() - last)}` };
  });
  return checks;
}
