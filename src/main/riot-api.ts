import * as db from "./db";
import fs from "fs";
import path from "path";
import { setTimeout as waitFor } from "timers/promises";
import { getDataDir } from "./paths";
import type { ProfileData, ProfileRankedEntry } from "../shared/api";
import { PROXY_BASE_URL } from "../shared/proxy";
import { isRiotNotFound } from "../shared/diagnostics-rules";
import { markFailure, markSuccess } from "./last-success";
import { logNetwork } from "./logger";
import {
  finishAt,
  nextSlot,
  RIOT_LIMITS,
  scaleLimits,
  windowUsage,
  type RateLimit,
} from "../shared/rate-limit";
import { getChampionDataVersion } from "./dragon";
import { redactRiotPath } from "../shared/redact-riot-path";

export type RiotRegionalRoute = "americas" | "europe" | "asia" | "sea";

export class RiotApiError extends Error {
  constructor(
    readonly status: number,
    readonly endpoint: string,
  ) {
    super(`Riot API returned ${status} for ${endpoint}`);
  }
}

const ROUTES: Record<string, RiotRegionalRoute> = {
  americas: "americas",
  na1: "americas",
  br1: "americas",
  la1: "americas",
  la2: "americas",
  oce: "americas",
  oc1: "americas",
  europe: "europe",
  euw1: "europe",
  eun1: "europe",
  tr1: "europe",
  ru: "europe",
  me1: "europe",
  asia: "asia",
  kr: "asia",
  jp1: "asia",
  sea: "sea",
  sg2: "sea",
  ph2: "sea",
  th2: "sea",
  tw2: "sea",
  vn2: "sea",
};

export function regionalRoute(platform: string | null | undefined): RiotRegionalRoute {
  if (!platform) {
    console.warn("[riot-api] regionalRoute called without platform, defaulting to europe");
    return "europe";
  }
  const normalized = platform.trim().toLowerCase();
  return ROUTES[normalized] ?? "americas";
}

export function normalizeMatchId(value: string): number | null {
  const id = Number(value.includes("_") ? value.slice(value.lastIndexOf("_") + 1) : value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function toMatchV5Id(gameId: number, platform: string): string {
  return `${platform.trim().toUpperCase()}_${gameId}`;
}

// `localPuuid` is the id this database knows the account by, when it differs from the API's `puuid`
export function normalizeMatchPayload(
  match: any,
  matchId: number,
  puuid: string,
  localPuuid = puuid,
) {
  const stored = (id: unknown) => (id === puuid ? localPuuid : (id ?? null));
  const info = match?.info;
  if (!info || !Array.isArray(info.participants)) {
    throw new Error(`Riot match ${matchId} did not include participant data`);
  }

  return {
    gameId: matchId,
    queueId: Number(info.queueId) || 0,
    gameMode: String(info.gameMode ?? "UNKNOWN"),
    gameCreation: Number(info.gameCreation) || 0,
    gameDuration: Number(info.gameDuration) || 0,
    gameVersion: String(info.gameVersion ?? ""),
    participants: info.participants.map((participant: any, index: number) => ({
      ...participant,
      participantId: participant.participantId ?? index + 1,
      summonerName: participant.riotIdGameName ?? participant.summonerName ?? null,
      riotIdGameName: participant.riotIdGameName ?? null,
      riotIdTagline: participant.riotIdTagline ?? null,
      puuid: stored(participant.puuid),
    })),
    participantIdentities: info.participants.map((participant: any) => ({
      player: {
        puuid: stored(participant.puuid),
        gameName: participant.riotIdGameName,
        tagLine: participant.riotIdTagline,
        summonerName: participant.summonerName,
        profileIcon: participant.profileIcon,
      },
    })),
    ownerPuuid: localPuuid,
  };
}

// A personal key's window is long enough that three retries of two, four and
// eight seconds do not cover it; the loop must stay alive long enough for the
// window to clear.
const MAX_RATE_LIMIT_RETRIES = 20;
let rateLimitPausedUntil = 0;
// Start times handed out, oldest first; only the largest window's worth is kept
const requestStarts: number[] = [];
// A share of the key's limits while the Dev download hub runs; null is the whole allowance
let pacedLimits: RateLimit[] | null = null;
// Response bodies received, for the hub's download speed
let receivedBytes = 0;

export function setRiotPacing(fraction: number | null): void {
  pacedLimits = fraction === null ? null : scaleLimits(RIOT_LIMITS, fraction);
}

export function getRiotPacing() {
  const now = Date.now();
  return {
    windows: windowUsage(requestStarts, now, pacedLimits ?? RIOT_LIMITS),
    pausedUntil: rateLimitPausedUntil > now ? rateLimitPausedUntil : null,
    receivedBytes,
  };
}

// When `count` more requests at the current pacing could all have started, 429 pause included
export function riotFinishAt(count: number): number {
  const now = Math.max(Date.now(), rateLimitPausedUntil);
  return finishAt(requestStarts, now, count, pacedLimits ?? RIOT_LIMITS);
}

// A stop given in `signal` ends the wait for a slot, which can be the rest of a two-minute window
async function acquireRequestSlot(signal?: AbortSignal): Promise<void> {
  const now = Date.now();
  const startAt = nextSlot(
    requestStarts,
    Math.max(now, rateLimitPausedUntil),
    pacedLimits ?? RIOT_LIMITS,
  );
  requestStarts.push(startAt);
  if (requestStarts.length > 100) requestStarts.shift();
  if (startAt <= now) return;
  try {
    await waitFor(startAt - now, undefined, { signal });
  } catch (err) {
    // A stopped wait gives its slot back, or the app's next request would wait for it
    const index = requestStarts.indexOf(startAt);
    if (index !== -1) requestStarts.splice(index, 1);
    throw err;
  }
}
async function riotFetch<T>(
  url: string,
  platform: string,
  _key?: string,
  tag?: string,
  stop?: AbortSignal,
): Promise<T> {
  const original = new URL(url);
  const originalQuery = original.search.slice(1);
  // The Worker expects the regional route (americas, europe, asia, sea) in the
  // query parameter, matching the regional Match-V5 hostname.
  const proxyUrl = `${PROXY_BASE_URL}/proxy${original.pathname}?platform=${encodeURIComponent(platform)}${
    originalQuery ? `&${originalQuery}` : ""
  }`;
  const logPrefix = tag ? `[sync ${tag}] ` : "";
  for (let attempt = 0; ; attempt++) {
    await acquireRequestSlot(stop);
    const startedAt = performance.now();
    const response = await fetch(proxyUrl, {
      headers: { Accept: "application/json" },
      signal: stop
        ? AbortSignal.any([AbortSignal.timeout(30_000), stop])
        : AbortSignal.timeout(30_000),
    }).catch((err: unknown) => {
      // A stop is not the service being down
      if (stop?.aborted) throw err;
      markFailure("riot", "Not reachable");
      logNetwork("riot", "unreachable", startedAt);
      throw err;
    });
    logNetwork("riot", response.status, startedAt);
    if (response.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
      const retryAfterHeader = response.headers.get("Retry-After");
      const retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      const retryAfterMs =
        Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
          ? retryAfterSeconds * 1000
          : Math.min(2 ** attempt * 1000, 60_000);
      rateLimitPausedUntil = Math.max(rateLimitPausedUntil, Date.now() + retryAfterMs);
      console.warn(
        `${logPrefix}Riot API 429 on ${redactRiotPath(proxyUrl)}, pausing for ${Math.round(retryAfterMs / 1000)}s (attempt ${attempt + 1}/${MAX_RATE_LIMIT_RETRIES})`,
      );
      continue;
    }
    const body = await response.text();
    receivedBytes += body.length;
    if (!response.ok) {
      // "No such thing" is an answer too
      if (isRiotNotFound(response.status, body)) markSuccess("riot");
      else markFailure("riot", `HTTP ${response.status}`);
      if (response.status !== 404) {
        console.error(
          `${logPrefix}Riot API error ${response.status} for ${redactRiotPath(proxyUrl)}: ${body || "<empty response>"}`,
        );
      }
      // Logged errors print their fields too, so the address is redacted before it is kept
      throw new RiotApiError(response.status, redactRiotPath(proxyUrl));
    }
    const parsed = JSON.parse(body) as T;
    markSuccess("riot");
    return parsed;
  }
}

export async function accountByRiotId(
  route: RiotRegionalRoute,
  platform: string,
  gameName: string,
  tagLine: string,
  tag?: string,
  stop?: AbortSignal,
): Promise<{ puuid: string; gameName: string; tagLine: string }> {
  return riotFetch(
    `https://${route}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
    platform,
    undefined,
    tag,
    stop,
  );
}

export async function resolveRiotPuuid(
  gameName: string,
  tagLine: string,
  platform: string,
): Promise<string> {
  const route = regionalRoute(platform);
  const url = `https://${route}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
  const data = await riotFetch<{ puuid: string }>(url, route, undefined, "account-v1");
  if (!data?.puuid) {
    console.warn("[riot] resolveRiotPuuid missing puuid");
    throw new Error("Could not resolve the account's puuid");
  }
  return data.puuid;
}

export async function getProfileDataByRiotId(
  gameName: string,
  tagLine: string,
  platform: string,
  force = false,
): Promise<ProfileData | { error: string } | null> {
  const normalizedGameName = gameName.trim();
  const normalizedTagLine = tagLine.trim();
  const normalizedPlatform = platform.trim().toLowerCase();
  const route = regionalRoute(normalizedPlatform);
  let account: { puuid: string; gameName: string; tagLine: string };
  try {
    account = await accountByRiotId(
      route,
      normalizedPlatform,
      normalizedGameName,
      normalizedTagLine,
    );
  } catch (err) {
    console.error("[profile] accountByRiotId failed:", err);
    throw err;
  }
  const profile = await getProfileData(account.puuid, normalizedPlatform, force);
  return profile
    ? {
        ...profile,
        gameName: account.gameName || normalizedGameName,
        tagLine: account.tagLine || normalizedTagLine,
      }
    : null;
}

interface SummonerResponse {
  id: string;
  profileIconId: number;
  summonerLevel: number;
  puuid: string;
}

interface MasteryResponse {
  championId: number;
  championPoints: number;
  championLevel: number;
}

interface LeagueResponse {
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
}

async function riotFetchOrNull<T>(url: string, platform: string): Promise<T | null> {
  try {
    return await riotFetch<T>(url, platform);
  } catch (err) {
    if (err instanceof RiotApiError && err.status === 404) return null;
    throw err;
  }
}

async function riotFetchOrNullCached<T>(
  url: string,
  platform: string,
  cachedValue: T | null,
  logLabel: string,
): Promise<T | null> {
  try {
    return await riotFetchOrNull<T>(url, platform);
  } catch (err) {
    if (err instanceof RiotApiError && err.status === 429 && cachedValue !== null) {
      console.warn(`[profile] 429 on ${logLabel}, falling back to cached value`);
      return cachedValue;
    }
    throw err;
  }
}

function rankedEntry(
  entries: LeagueResponse[] | null,
  queueType: string,
): ProfileRankedEntry | null {
  const entry = entries?.find((candidate) => candidate.queueType === queueType);
  return entry
    ? {
        tier: entry.tier,
        rank: entry.rank,
        leaguePoints: entry.leaguePoints,
        wins: entry.wins,
        losses: entry.losses,
      }
    : null;
}

type CachedProfileMaster = {
  summoner: SummonerResponse | null;
  mastery: MasteryResponse[] | null;
  masteryScore: number | null;
  league: LeagueResponse[] | null;
  fetchedAt: number;
};
const profileMasterCache = new Map<string, CachedProfileMaster>();
const PROFILE_MASTER_TTL_MS = 10 * 60 * 1000;
type PersistedProfileMaster = {
  version: 1;
  entries: Record<string, CachedProfileMaster>;
};

const PROFILE_MASTER_FILE = () => path.join(getDataDir(), "profile-master-cache.json");

function loadProfileMasterCacheFromDisk(): void {
  try {
    const raw = fs.readFileSync(PROFILE_MASTER_FILE(), "utf8");
    const parsed = JSON.parse(raw) as PersistedProfileMaster;
    if (parsed?.version !== 1 || !parsed.entries) return;
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [key, entry] of Object.entries(parsed.entries)) {
      if (entry?.fetchedAt && entry.fetchedAt > cutoff) {
        profileMasterCache.set(key, entry);
      }
    }
  } catch {
    // Missing or unreadable cache file is fine — a fresh fetch will rebuild it.
  }
}

function saveProfileMasterCacheToDisk(): void {
  try {
    const entries: Record<string, CachedProfileMaster> = {};
    for (const [key, entry] of profileMasterCache) entries[key] = entry;
    fs.writeFileSync(
      PROFILE_MASTER_FILE(),
      JSON.stringify({ version: 1, entries } satisfies PersistedProfileMaster),
    );
  } catch (err) {
    console.error("Failed to persist profile master cache:", err);
  }
}

loadProfileMasterCacheFromDisk();

export async function getProfileData(
  puuid: string,
  platform: string,
  force = false,
): Promise<ProfileData | null> {
  const normalizedPlatform = platform.trim().toLowerCase();
  const base = `https://${normalizedPlatform}.api.riotgames.com`;
  const now = Date.now();
  const cacheKey = `${normalizedPlatform}:${puuid}`;
  const cachedMaster = profileMasterCache.get(cacheKey);
  const cacheUsable =
    !force && cachedMaster && now - cachedMaster.fetchedAt < PROFILE_MASTER_TTL_MS;

  let summoner: SummonerResponse | null;
  let mastery: MasteryResponse[] | null;
  let masteryScore: number | null;
  let league: LeagueResponse[] | null;

  if (cacheUsable) {
    summoner = cachedMaster!.summoner;
    mastery = cachedMaster!.mastery;
    masteryScore = cachedMaster!.masteryScore;
    league = cachedMaster!.league;
  } else {
    const [freshSummoner, freshMastery, freshScore] = await Promise.all([
      riotFetchOrNullCached<SummonerResponse>(
        `${base}/lol/summoner/v4/summoners/by-puuid/${encodeURIComponent(puuid)}`,
        normalizedPlatform,
        cachedMaster?.summoner ?? null,
        "summoner",
      ),
      riotFetchOrNullCached<MasteryResponse[]>(
        `${base}/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(puuid)}`,
        normalizedPlatform,
        cachedMaster?.mastery ?? null,
        "mastery",
      ),
      riotFetchOrNullCached<number>(
        `${base}/lol/champion-mastery/v4/scores/by-puuid/${encodeURIComponent(puuid)}`,
        normalizedPlatform,
        cachedMaster?.masteryScore ?? null,
        "mastery score",
      ),
    ]);
    summoner = freshSummoner;
    mastery = freshMastery;
    masteryScore = freshScore;

    let freshLeague = await riotFetchOrNullCached<LeagueResponse[]>(
      `${base}/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`,
      normalizedPlatform,
      cachedMaster?.league ?? null,
      "league by-puuid",
    );
    if (!freshLeague && summoner?.id) {
      freshLeague = await riotFetchOrNullCached<LeagueResponse[]>(
        `${base}/lol/league/v4/entries/by-summoner/${encodeURIComponent(summoner.id)}`,
        normalizedPlatform,
        cachedMaster?.league ?? null,
        "league by-summoner",
      );
    }
    league = freshLeague;

    profileMasterCache.set(cacheKey, {
      summoner,
      mastery,
      masteryScore,
      league,
      fetchedAt: now,
    });
    saveProfileMasterCacheToDisk();
  }

  const masteryEntries = mastery ?? [];
  const topMasteryEntries = [...masteryEntries]
    .sort((left, right) => right.championPoints - left.championPoints)
    .slice(0, 5)
    .map(({ championId, championPoints, championLevel }) => ({
      championId,
      championPoints,
      championLevel,
    }));

  if (!summoner) return null;
  return {
    puuid: summoner.puuid || puuid,
    gameName: db.getSetting("riot_game_name") ?? "Summoner",
    tagLine: db.getSetting("riot_tag_line") ?? "",
    platform: normalizedPlatform,
    profileIconId: summoner.profileIconId,
    summonerLevel: summoner.summonerLevel,
    dataDragonVersion: getChampionDataVersion(),
    // Riot's live mastery totals can differ slightly from op.gg's cached snapshot.
    masteryPoints: mastery?.reduce((total, entry) => total + entry.championPoints, 0) ?? 0,
    masteryScore: masteryScore ?? 0,
    totalMasteryPoints: 0,
    totalMasteryScore: 0,
    topMasteryChampions: topMasteryEntries,
    allMasteryChampions:
      mastery?.map(({ championId, championPoints, championLevel }) => ({
        championId,
        championPoints,
        championLevel,
      })) ?? null,
    rankedSolo: rankedEntry(league, "RANKED_SOLO_5x5"),
    rankedFlex: rankedEntry(league, "RANKED_FLEX_SR"),
    leagueRead: league !== null,
  };
}

export function friendlyRiotError(err: unknown, context: "account" | "match" = "match"): string {
  if (err instanceof RiotApiError) {
    if (err.status === 401 || err.status === 403)
      return "Riot API key is missing, invalid, or expired";
    if (err.status === 404) {
      return context === "account"
        ? "Riot account not found. Check that the GameName#TagLine is correct and that the account exists on the selected server."
        : "Riot match not found.";
    }
    if (err.status === 429) return "Riot API rate limit reached — try again later";
    if (err.status >= 500) return "Riot API is temporarily unavailable";
  }
  return err instanceof Error ? err.message : String(err);
}

export async function fetchMatchV5(
  gameId: number,
  platform: string,
  stop?: AbortSignal,
): Promise<any> {
  const route = regionalRoute(platform);
  return riotFetch<any>(
    `https://${route}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(toMatchV5Id(gameId, platform))}`,
    route,
    undefined,
    `match-${gameId}`,
    stop,
  );
}

// One page of an account's game ids, newest first; `puuid` is the API's id of the account
export async function fetchMatchIdsPage(
  puuid: string,
  platform: string,
  start: number,
  count: number,
  stop?: AbortSignal,
): Promise<number[]> {
  const route = regionalRoute(platform);
  const page = await riotFetch<string[]>(
    `https://${route}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?start=${start}&count=${count}`,
    route,
    undefined,
    undefined,
    stop,
  );
  return page.map(normalizeMatchId).filter((id): id is number => id !== null);
}

export async function fetchMatchTimeline(
  gameId: number,
  platform: string,
  stop?: AbortSignal,
): Promise<any> {
  const route = regionalRoute(platform);
  // Riot Match-V5 requires the matchId to carry the platform prefix
  // (EUN1_4011462332), while we store the bare numeric game_id in SQLite.
  const fullMatchId = `${platform.toUpperCase()}_${gameId}`;
  const payload = await riotFetch<any>(
    `https://${route}.api.riotgames.com/lol/match/v5/matches/${fullMatchId}/timeline`,
    route,
    undefined,
    `timeline-${gameId}`,
    stop,
  );
  return payload;
}
