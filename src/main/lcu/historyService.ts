import * as db from "../db";
import { holdLadderGame } from "../ladder";
import { markFailure, markSuccess } from "../last-success";
import { logNetwork } from "../logger";
import { frameCount, parseTimeline } from "../timeline";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM } from "../../shared/queues";
import { fullDataMiss } from "../../shared/full-data";
import { sgpPageIds } from "../../shared/bulk-download";
import { lcuRequest, getCurrentSummoner, leagueBusy } from "./connection";

// --- Deep history (SGP) ---------------------------------------------------
//
// The LCU's match list is capped at 20 games: begIndex/endIndex are accepted
// but ignored by the backend, so paging it just returns the same 20 over and
// over. The client itself gets its ids from Riot's player-platform service
// instead, which does honour startIndex/count and reaches back years. We use
// the same endpoint to get ids, then hydrate each one through the LCU — that
// still returns full detail for arbitrary old games, in the shape we parse.

const SGP_HOSTS = [
  "https://usw2-red.pp.sgp.pvp.net",
  "https://euc1-red.pp.sgp.pvp.net",
  "https://apne1-red.pp.sgp.pvp.net",
  "https://apse1-red.pp.sgp.pvp.net",
];

const SGP_HOST_BY_REGION: Record<string, string> = {
  NA: SGP_HOSTS[0],
  BR: SGP_HOSTS[0],
  LAN: SGP_HOSTS[0],
  LAS: SGP_HOSTS[0],
  LA1: SGP_HOSTS[0],
  LA2: SGP_HOSTS[0],
  EUW: SGP_HOSTS[1],
  EUNE: SGP_HOSTS[1],
  EUN: SGP_HOSTS[1],
  TR: SGP_HOSTS[1],
  RU: SGP_HOSTS[1],
  ME: SGP_HOSTS[1],
  KR: SGP_HOSTS[2],
  JP: SGP_HOSTS[2],
  OCE: SGP_HOSTS[3],
  OC1: SGP_HOSTS[3],
  PH: SGP_HOSTS[3],
  SG: SGP_HOSTS[3],
  TH: SGP_HOSTS[3],
  TW: SGP_HOSTS[3],
  VN: SGP_HOSTS[3],
};

const SGP_PAGE_SIZE = 100;

// Safety bound only. Paging normally ends when the service returns a short
// page; this just stops a runaway loop, and hitting it is reported rather than
// silently trimming someone's history.
export const SGP_MAX_PAGES = 2000;

// Shard probing walks candidates in turn, so one unresponsive host must not
// stall the whole search. Paging gets longer, since those requests do real work.
const SGP_PROBE_TIMEOUT_MS = 8_000;

const SGP_PAGE_TIMEOUT_MS = 30_000;

const sgpHosts = new Map<string, { platform: string | null; host: string }>();

function platformHost(platform: string | null): string | undefined {
  const upper = platform?.toUpperCase() ?? "";
  return SGP_HOST_BY_REGION[upper] ?? SGP_HOST_BY_REGION[upper.replace(/\d+$/, "")];
}

// Match-V5 doesn't serve Mayhem, so its timelines can only come from the client
// Returns how many frames were stored
export async function fetchClientTimeline(gameId: number): Promise<number> {
  const raw: any = await lcuRequest(`/lol-match-history/v1/game-timelines/${gameId}`);
  const parsed = parseTimeline(raw);
  if (parsed.frames.length === 0) throw new Error(`LCU request failed: 404 empty ${gameId}`);
  db.insertTimeline(gameId, parsed, raw);
  return frameCount(parsed);
}

// The summary as the service sends it, and a way to ask for the rest of the same game
async function fetchSummary(gameId: number, account?: { puuid: string; platform: string | null }) {
  const known = db.resolveGamePlatform(gameId);
  const guess = known ? null : db.platformGuesses(gameId);
  const platforms = known ? [known] : guess!.platforms;
  if (platforms.length === 0) throw new Error(`No platform found for game ${gameId}`);
  const token = await fetchSgpToken();
  const get = async (host: string, platform: string, kind: "SUMMARY" | "DETAILS"): Promise<any> => {
    const response = await historyFetch(
      `${host}/match-history-query/v1/products/lol/${platform.toUpperCase()}_${gameId}/${kind}`,
      token,
    );
    if (!response.ok) throw new SgpHttpError(response.status, kind);
    const body: any = await response.json();
    return body.json ?? body;
  };

  let platform = "";
  let matchHost = "";
  let summary: any;
  // Kept for the case where no server has the game: anything but a 404 says nothing about it
  let failure: unknown;
  for (const candidate of platforms) {
    try {
      const mapped = platformHost(candidate);
      const sameRegion = account && mapped === platformHost(account.platform);
      const knownHost = sameRegion ? sgpHosts.get(account.puuid) : undefined;
      const fallbackAccount = mapped ? null : (account ?? (await getCurrentSummoner()));
      const host =
        knownHost?.host ??
        mapped ??
        (fallbackAccount &&
          (await resolveSgpHost(fallbackAccount.puuid, token, fallbackAccount.platform)));
      if (!host) throw new Error(`Could not resolve the match history shard for ${candidate}`);
      const answer = await get(host, candidate, "SUMMARY");
      if (!answer || (answer.gameId != null && Number(answer.gameId) !== gameId)) {
        throw new Error("The match history service returned another match");
      }
      // A guessed server may hold an older game under this id
      if (guess && !(Math.abs(answer.gameCreation - guess.created) < 60 * 60 * 1000)) continue;
      platform = candidate;
      matchHost = host;
      summary = answer;
      break;
    } catch (err) {
      if (!(err instanceof SgpHttpError && err.status === 404)) failure ??= err;
    }
  }
  if (!platform && failure) throw failure;
  if (!platform) throw new SgpHttpError(404, `SUMMARY on ${platforms.join(", ")}`);
  db.saveGameExtra(gameId, "sgp_summary", summary);
  return { summary, platform, get: (kind: "DETAILS") => get(matchHost, platform, kind) };
}

// The match history service has what the client leaves out for Mayhem and ARAM: the whole
// timeline (items, skill order, per-minute stats) and every number of the match summary
export async function fetchFullMatchData(
  gameId: number,
  account?: { puuid: string; platform: string | null },
  summaryStored?: () => void,
): Promise<void> {
  const { summary, get } = await fetchSummary(gameId, account);
  summaryStored?.();
  const details = await get("DETAILS");
  const parsed = parseTimeline(details);
  if (parsed.frames.length === 0) throw new Error(`Empty timeline for game ${gameId}`);
  db.refreshParticipantTelemetry({ ...summary, gameId });
  db.insertTimeline(gameId, parsed, details);
}

// The older sources, so a game still gets a timeline if the history service fails
async function fetchFallbackTimeline(gameId: number, queueId: number): Promise<boolean> {
  if (db.getTimelineStatus(gameId)?.frame_count) return false;
  if (MAYHEM_QUEUE_IDS.includes(queueId)) await fetchClientTimeline(gameId);
  else if (!db.isTimelineSkippedQueue(queueId)) await db.fetchAndStoreTimeline(gameId);
  return Boolean(db.getTimelineStatus(gameId)?.frame_count);
}

async function fetchMatchData(gameId: number, queueId: number, stored: () => void): Promise<void> {
  let changed = false;
  try {
    await fetchFullMatchData(gameId, undefined, () => {
      changed = true;
    });
  } catch (err) {
    // Keep retrying the richer source, even if the fallback filled the timeline.
    const fallbackStored = await fetchFallbackTimeline(gameId, queueId).catch(() => false);
    changed ||= fallbackStored;
    throw err;
  } finally {
    if (changed) stored();
  }
}

const FULL_DATA_BATCH = 25;

// Asked this session; asked again after a restart instead of on every poll
const fullDataTried = new Set<number>();

// A round asks for every game still lacking full data once: at start, then every 2.5 h, to go
// easy on the rate limits. A new game gets its data right after it is stored, not from here.
const FULL_DATA_ROUND_EVERY = 2.5 * 60 * 60 * 1000;
let nextRoundAt = 0;
// Games asked in the round under way, or null between rounds
let round: Set<number> | null = null;

// Catches up stored games of every queue a few per poll, since the service may drop old ones
export async function syncFullMatchData(stored: (gameId: number) => void): Promise<void> {
  if (!round) {
    if (Date.now() < nextRoundAt) return;
    round = new Set();
  }
  const asked = round;
  const pending = db.listGamesMissingFullData(undefined, {
    limit: FULL_DATA_BATCH,
    tried: fullDataTried,
    round: asked,
  });
  if (pending.length === 0) {
    round = null;
    nextRoundAt = Date.now() + FULL_DATA_ROUND_EVERY;
    return;
  }

  for (const { game_id: gameId, game_creation: created, queue_id: queueId } of pending) {
    if (leagueBusy()) return;
    asked.add(gameId);
    try {
      await fetchMatchData(gameId, queueId, () => stored(gameId));
      // An answer without everything would otherwise be downloaded again on every poll
      fullDataTried.add(gameId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.log(`[timeline] full data fetch failed for game ${gameId}: ${message}`);
      if (isOffline(err)) {
        // No network says nothing about this game
        asked.delete(gameId);
        return;
      }
      const miss = fullDataMiss(
        err instanceof SgpHttpError ? err.status : null,
        Date.now() - created,
      );
      if (miss === "later") {
        // The rest of the round waits for a later poll
        asked.delete(gameId);
        return;
      }
      if (miss !== "next-round") fullDataTried.add(gameId);
      // Like the downloader does, so restarts stop asking
      if (miss === "set-aside" && hostServesSavedAccounts()) db.markIgnoredGame(gameId);
    }
  }
}

const SUMMARY_BATCH = 10;
// shortcut: a game the service no longer holds is asked again each start; store the miss if that costs too much
const summaryTried = new Set<number>();

// fetch throws a TypeError when nothing answers, and these names when the wait runs out
const isOffline = (err: unknown): boolean =>
  err instanceof Error &&
  (err.message === "fetch failed" || err.name === "TimeoutError" || err.name === "AbortError");

// Games stored before whole summaries were kept, a few per poll, newest first
export async function syncMatchSummaries(stored: (gameId: number) => void): Promise<void> {
  const ignored = db.getIgnoredGameIds();
  const pending = db
    .listGamesMissingSummary()
    .filter((g) => !summaryTried.has(g.game_id) && !ignored.has(g.game_id))
    .slice(0, SUMMARY_BATCH);
  for (const { game_id: gameId, game_creation: created } of pending) {
    if (leagueBusy()) return;
    try {
      await fetchSummary(gameId);
      stored(gameId);
    } catch (err) {
      const status = err instanceof SgpHttpError ? err.status : null;
      console.log(`[summary] fetch failed for game ${gameId}:`, err);
      if (isOffline(err)) return;
      // Throttled or down: the same game again on a later poll
      if (fullDataMiss(status, Date.now() - created) === "later") return;
      // Anything but "not there" may be an outage: stop this round instead of using up the list
      if (status !== 404) {
        summaryTried.add(gameId);
        return;
      }
    }
    summaryTried.add(gameId);
  }
}

// `stored` runs once the full data is in, so open views can show it. The ranking waits for this
// fetch, so call it right after the game is stored, before anything that sends.
export async function autoFetchTimelineQuiet(
  gameId: number,
  queueId: number,
  stored: () => void,
): Promise<void> {
  if (queueId === QUEUE_ID_MAYHEM_CUSTOM) return;

  // Keep the post-game screen responsive; a failed timeline request must
  // not change the outcome of the match capture.
  const release = holdLadderGame(gameId);
  let changed = false;
  await fetchMatchData(gameId, queueId, () => {
    changed = true;
  })
    .catch((err) => {
      console.log(
        `[timeline] auto-fetch failed for game ${gameId}:`,
        err instanceof Error ? err.message : err,
      );
    })
    .finally(() => {
      release();
      if (changed) stored();
    });
}

function sgpMatchIdsUrl(host: string, puuid: string, startIndex: number, count: number) {
  return (
    `${host}/match-history-query/v1/products/lol/player/${puuid}` +
    `?startIndex=${startIndex}&count=${count}&tagsQueryType=AND`
  );
}

// A request to the match history service, noted for Diagnostics
export async function historyFetch(
  url: string,
  token: string,
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<Response> {
  const startedAt = performance.now();
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.any([
      AbortSignal.timeout(options.timeoutMs ?? SGP_PAGE_TIMEOUT_MS),
      ...(options.signal ? [options.signal] : []),
    ]),
  }).catch((err: unknown) => {
    markFailure("history", "Not reachable");
    logNetwork("history", "unreachable", startedAt);
    throw err;
  });
  logNetwork("history", response.status, startedAt);
  // A game the server does not have is an answer too
  if (response.ok || response.status === 404) markSuccess("history");
  else markFailure("history", `HTTP ${response.status}`);
  return response;
}

// The LCU's league-session token used to be accepted here, but the service now
// answers it with 403 "RBAC: access denied". The RSO access token is what the
// entitlement follows, and it lives an hour instead of ten minutes. The old one
// stays as a fallback in case the requirement differs by region or flips back.
export async function fetchSgpToken(): Promise<string> {
  try {
    const rso = (await lcuRequest("/lol-rso-auth/v1/authorization/access-token")) as any;
    const token = typeof rso === "string" ? rso : rso?.token;
    if (typeof token === "string" && token) return token;
  } catch {
    // Fall through to the legacy token
  }

  const legacy = (await lcuRequest("/lol-league-session/v1/league-session-token")) as any;
  if (typeof legacy !== "string" || !legacy) {
    throw new Error("League client hasn't finished signing in — try again in a moment");
  }
  return legacy;
}

// Carries the status through so a caller can tell a shard that has stopped
// serving this account apart from a service that is merely unhappy.
export class SgpHttpError extends Error {
  constructor(
    readonly status: number,
    what?: string,
  ) {
    super(`Match history service returned ${status}${what ? ` for ${what}` : ""}`);
  }
}

// A shard answers this way for a player it doesn't hold, which is what an
// account transfer or a Riot re-shard leaves us with: the remembered host is
// now the wrong one, and stays wrong until we go looking again.
export const SGP_REHOME_STATUSES = new Set([401, 403, 404]);

// The service is sharded by geography, not by game region, so the region map is
// a first guess only. Probe candidates until one answers, then remember it.
async function probeSgpHost(
  puuid: string,
  token: string,
  platform: string | null,
  skip?: string,
): Promise<string | null> {
  const guess = platformHost(platform);
  const candidates = guess ? [guess, ...SGP_HOSTS.filter((h) => h !== guess)] : SGP_HOSTS;
  for (const host of candidates) {
    if (host === skip) continue;
    try {
      const response = await fetch(sgpMatchIdsUrl(host, puuid, 0, 1), {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(SGP_PROBE_TIMEOUT_MS),
      });
      if (response.ok) {
        const ids = sgpPageIds(await response.json());
        if (ids.length === 0 && host !== guess) continue;
        sgpHosts.set(puuid, { platform, host });
        return host;
      }
    } catch {
      // Try the next shard
    }
  }

  return null;
}

// Setting a miss aside affects the whole library, so require a shard shared by all saved accounts.
export function hostServesSavedAccounts(): boolean {
  const platforms = db.savedPlatforms();
  const host = platforms[0] && platformHost(platforms[0]);
  return (
    !!host &&
    platforms.every((platform) => platformHost(platform) === host) &&
    sgpHosts.size > 0 &&
    [...sgpHosts.values()].every((known) => known.host === host)
  );
}

export async function resolveSgpHost(
  puuid: string,
  token: string,
  platform: string | null,
): Promise<string> {
  const cached = sgpHosts.get(puuid);
  const host =
    cached?.platform === platform ? cached.host : await probeSgpHost(puuid, token, platform);
  if (!host) {
    throw new Error("Could not reach Riot's match history service for your region");
  }
  return host;
}

// Re-probe a remembered host on a shard error, but replace it only if another shard actually
// answers, since an expired token fails everywhere and is not the host's fault.
export async function listAccountMatchIds(
  puuid: string,
  token: string,
  platform: string | null,
  stopAfterPage: (pageIds: number[]) => boolean,
): Promise<{ ids: number[]; truncated: boolean }> {
  const host = await resolveSgpHost(puuid, token, platform);
  try {
    return await fetchAllMatchIds(host, puuid, token, stopAfterPage);
  } catch (error) {
    if (!(error instanceof SgpHttpError) || !SGP_REHOME_STATUSES.has(error.status)) throw error;
    const next = await probeSgpHost(puuid, token, platform, host);
    if (!next) throw error;
    return fetchAllMatchIds(next, puuid, token, stopAfterPage);
  }
}

async function fetchAllMatchIds(
  host: string,
  puuid: string,
  token: string,
  stopAfterPage: (pageIds: number[]) => boolean,
): Promise<{ ids: number[]; truncated: boolean }> {
  const ids: number[] = [];

  for (let page = 0; page < SGP_MAX_PAGES; page++) {
    const response = await historyFetch(
      sgpMatchIdsUrl(host, puuid, page * SGP_PAGE_SIZE, SGP_PAGE_SIZE),
      token,
    );
    if (!response.ok) {
      throw new SgpHttpError(response.status);
    }

    const pageIds = sgpPageIds(await response.json());
    if (pageIds.length === 0) {
      console.log(
        `[backfill] SGP returned an empty page at startIndex=${page * SGP_PAGE_SIZE} — end of history reached`,
      );
      return { ids, truncated: false };
    }
    console.log(
      `[backfill] page ${page}: got ${pageIds.length} ids (startIndex=${page * SGP_PAGE_SIZE})`,
    );

    ids.push(...pageIds);

    // A short page means we've reached the end of the account's history
    if (pageIds.length < SGP_PAGE_SIZE) {
      console.log(
        `[backfill] SGP returned a short page (${pageIds.length} ids) at startIndex=${page * SGP_PAGE_SIZE} — treating as end of history`,
      );
      return { ids, truncated: false };
    }
    if (stopAfterPage(pageIds)) {
      console.log(
        `[backfill] stopAfterPage returned true at page ${page} — all ids on this page were already known`,
      );
      return { ids, truncated: false };
    }
  }

  console.log(
    `[backfill] stopped after ${SGP_MAX_PAGES} pages (${ids.length} ids) — this means the SGP page cap was hit`,
  );
  return { ids, truncated: true };
}
