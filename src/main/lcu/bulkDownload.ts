import type { BrowserWindow } from "electron";
import * as db from "../db";
import { frameCount, parseTimeline } from "../timeline";
import {
  planBatches,
  retryAfterMs,
  type BulkBatch,
  type BulkDownloadProgress,
} from "../../shared/bulk-download";
import { notifyGamesUpdated } from "./backfill";
import { friendlyErrorMessage } from "./connection";
import {
  fetchAllMatchIds,
  fetchSgpToken,
  historyFetch,
  resolveSgpHost,
  SgpHttpError,
} from "./historyService";

// Full data for stored games, fetched a batch of positions at a time from the player's own list
// instead of one request per game. One request at a time, with a pause between them.

const REQUEST_GAP_MS = 500;
// 50 games of timeline are tens of MB
const BATCH_TIMEOUT_MS = 180_000;
const MAX_RATE_LIMIT_RETRIES = 5;

let running = false;
let progress: BulkDownloadProgress | null = null;
let abort = new AbortController();

export function isBulkDownloadRunning(): boolean {
  return running;
}

export function getBulkDownloadProgress(): BulkDownloadProgress | null {
  return progress;
}

export function cancelBulkDownload(): void {
  if (running) abort.abort();
}

function sleep(ms: number): Promise<void> {
  return sleepUnlessAborted(ms, abort.signal);
}

// Ends early when the run is stopped
export function sleepUnlessAborted(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export type SgpSession = { host: string; token: string };

// Games come as { metadata, json }, the same body the single-game endpoint returns
export async function fetchSgpBatch(
  session: SgpSession,
  puuid: string,
  kind: "SUMMARY" | "DETAILS",
  batch: BulkBatch,
  onWait: (until: number | null) => void,
  signal: AbortSignal,
): Promise<{ games: any[]; bytes: number }> {
  const url =
    `${session.host}/match-history-query/v1/products/lol/player/${puuid}/${kind}` +
    `?startIndex=${batch.startIndex}&count=${batch.count}&tagsQueryType=AND`;
  let rateLimited = 0;
  let renewed = false;
  for (;;) {
    const response = await historyFetch(url, session.token, {
      timeoutMs: BATCH_TIMEOUT_MS,
      signal,
    });
    if (response.status === 429 && rateLimited++ < MAX_RATE_LIMIT_RETRIES) {
      const wait = retryAfterMs(response.headers.get("retry-after"));
      onWait(Date.now() + wait);
      await sleepUnlessAborted(wait, signal);
      onWait(null);
      if (signal.aborted) return { games: [], bytes: 0 };
      continue;
    }
    // The access token lives an hour and a run can outlast it
    if ((response.status === 401 || response.status === 403) && !renewed) {
      renewed = true;
      session.token = await fetchSgpToken();
      continue;
    }
    if (!response.ok) throw new SgpHttpError(response.status, kind);
    const bytes = await response.arrayBuffer();
    const body = JSON.parse(Buffer.from(bytes).toString("utf8"));
    return { games: Array.isArray(body?.games) ? body.games : [], bytes: bytes.byteLength };
  }
}

// Stores what the service returned for the wanted games; says what each one got
export function storeSgpBatch(
  summaries: any[],
  details: any[],
  wanted: ReadonlySet<number>,
): Array<{ gameId: number; queueId: number | null; timelineFrames: number }> {
  const timelineOf = new Map<number, any>();
  for (const game of details) {
    const body = game?.json ?? game;
    if (Number.isFinite(Number(body?.gameId))) timelineOf.set(Number(body.gameId), body);
  }
  const stored = [];
  for (const game of summaries) {
    const summary = game?.json ?? game;
    const gameId = Number(summary?.gameId);
    if (!wanted.has(gameId)) continue;
    db.refreshParticipantTelemetry({ ...summary, gameId });
    const timeline = timelineOf.get(gameId);
    const parsed = timeline ? parseTimeline(timeline) : null;
    const timelineFrames = parsed ? frameCount(parsed) : 0;
    if (parsed && timelineFrames > 0) db.insertTimeline(gameId, parsed, timeline);
    const queueId = Number(summary?.queueId);
    stored.push({ gameId, queueId: Number.isFinite(queueId) ? queueId : null, timelineFrames });
  }
  return stored;
}

type AccountPlan = {
  puuid: string;
  name: string;
  listTotal: number;
  missing: Set<number>;
  batches: BulkBatch[];
};

export async function startBulkDownload(puuids: string[], win: BrowserWindow | null) {
  if (running) return;
  running = true;
  abort = new AbortController();
  const current: BulkDownloadProgress = {
    phase: "preparing",
    account: null,
    accountIndex: 0,
    accountCount: puuids.length,
    gamesTotal: 0,
    gamesDone: 0,
    gamesMissing: 0,
    rangeFrom: 0,
    rangeTo: 0,
    listTotal: 0,
    bytes: 0,
    startedAt: Date.now(),
    waitUntil: null,
    cancelled: false,
    error: null,
  };
  progress = current;
  const emit = () => {
    if (win && !win.isDestroyed())
      win.webContents.send("lcu:bulk-download-progress", { ...current });
  };
  emit();

  try {
    const session: SgpSession = { host: "", token: await fetchSgpToken() };
    session.host = await resolveSgpHost(puuids[0], session.token);

    const plans: AccountPlan[] = [];
    for (const puuid of puuids) {
      if (abort.signal.aborted) break;
      const snapshot = db.getAccountSnapshot(puuid);
      current.account = snapshot?.gameName
        ? `${snapshot.gameName}#${snapshot.tagLine ?? ""}`
        : puuid.slice(0, 8);
      emit();
      const { ids } = await fetchAllMatchIds(session.host, puuid, session.token, () => false);
      const missing = new Set(db.listGamesMissingFullData(puuid).map((g) => g.game_id));
      const onService = new Set(ids);
      const batches = planBatches(ids, missing);
      current.gamesTotal += ids.filter((id) => missing.has(id)).length;
      current.gamesMissing += [...missing].filter((id) => !onService.has(id)).length;
      plans.push({ puuid, name: current.account, listTotal: ids.length, missing, batches });
    }

    current.phase = "downloading";
    emit();
    for (const [index, plan] of plans.entries()) {
      current.accountIndex = index + 1;
      current.account = plan.name;
      current.listTotal = plan.listTotal;
      for (const batch of plan.batches) {
        if (abort.signal.aborted) break;
        current.rangeFrom = batch.startIndex + 1;
        current.rangeTo = batch.startIndex + batch.count;
        emit();
        const onWait = (until: number | null) => {
          current.waitUntil = until;
          emit();
        };
        const { signal } = abort;
        const summaries = await fetchSgpBatch(
          session,
          plan.puuid,
          "SUMMARY",
          batch,
          onWait,
          signal,
        );
        await sleep(REQUEST_GAP_MS);
        const details = await fetchSgpBatch(session, plan.puuid, "DETAILS", batch, onWait, signal);
        if (abort.signal.aborted) break;
        current.bytes += summaries.bytes + details.bytes;
        current.gamesDone += storeSgpBatch(summaries.games, details.games, plan.missing).length;
        emit();
        notifyGamesUpdated(win);
        await sleep(REQUEST_GAP_MS);
      }
    }
    current.phase = "done";
  } catch (err) {
    if (abort.signal.aborted) {
      // The cancel aborted a request in flight; that is the user's own stop, not a failure
      current.phase = "done";
    } else {
      current.phase = "error";
      current.error = err instanceof SgpHttpError ? err.message : friendlyErrorMessage(err);
    }
  } finally {
    current.cancelled = abort.signal.aborted;
    current.waitUntil = null;
    running = false;
    emit();
    notifyGamesUpdated(win);
  }
}
