import { setTimeout as sleep } from "timers/promises";
import * as db from "../db";
import { frameCount, parseTimeline } from "../timeline";
import { retryAfterMs, type BulkBatch } from "../../shared/bulk-download";
import { fetchSgpToken, historyFetch, SgpHttpError } from "./historyService";

// Full data for stored games, fetched a batch of positions at a time from the player's own list
// instead of one request per game. The downloader's SGP bulk source drives these.

// 50 games of timeline are tens of MB
const BATCH_TIMEOUT_MS = 180_000;
const MAX_RATE_LIMIT_RETRIES = 5;

// Ends early when the run is stopped
export function sleepUnlessAborted(ms: number, signal: AbortSignal): Promise<void> {
  // It rejects only when aborted, and every caller checks the signal next
  return sleep(ms, undefined, { signal }).catch(() => undefined);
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
    if (!Array.isArray(body?.games))
      throw new Error("The match history service returned an invalid game batch");
    return { games: body.games, bytes: bytes.byteLength };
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
    db.saveGameExtra(gameId, "sgp_summary", summary);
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
