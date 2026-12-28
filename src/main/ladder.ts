// The online ARAM Mayhem and ARAM rankings: asks for consent once, then sends the games played after it,
// and reads the public leaderboard.
// The token and the sent match never go to a log.
import { app, type BrowserWindow } from "electron";
import { currentTransfer } from "./activity";
import { confirm, whenConfirmReady } from "./confirm";
import { getSetting, setSetting } from "./db";
import {
  ladderLiveAccount,
  ladderMatch,
  ladderRecordPatch,
  markLadderUpload,
  markRawLadderAttempt,
  pendingLadderGames,
  pendingRawLadderGames,
  rawLadderGame,
} from "./db/ladder";
import { ladderRawPatch } from "./db/ladder-raw";
import { loadRecordItems } from "./dragon";
import { getStatus, leagueBusy } from "./lcu/connection";
import { logNetwork } from "./logger";
import {
  ladderAction,
  LADDER_PLATFORMS,
  isLeaderboard,
  isLadderRecords,
  LADDER_BASE_URL,
  LADDER_RECORD_STATS,
  LADDER_SITE_URL,
  LADDER_MAX_SERVER_ERRORS,
  LADDER_RELEASED,
  type Leaderboard,
  type LadderMode,
  type LadderPeriod,
  type LadderRecords,
} from "../shared/ladder";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_ARAM } from "../shared/queues";

const RETRY_EVERY_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 15_000;
const RETRY_FAILED_EVERY_MS = 6 * 60 * 60 * 1000;

// A dev run works on the real database, so it sends only to a server named on purpose
const baseUrl = () =>
  app.isPackaged ? (LADDER_RELEASED ? LADDER_BASE_URL : undefined) : process.env.RIFT_LADDER_URL;

export const ladderAvailable = (): boolean => !!baseUrl();

// Only games played from this moment on are sent
export function setLadderEnabled(on: boolean): void {
  setSetting("ladder_enabled", String(on));
  setSetting("ladder_notice_seen", "true");
  // The consent question and the settings switch both tell about Live games
  setSetting("ladder_live_notice", "true");
  if (!on) return;
  const now = String(Date.now());
  setSetting("ladder_since", now);
  setSetting("ladder_aram_since", now);
}

// Unset until this version has run with the consent: no ARAM game goes before that
const aramSince = () => Number(getSetting("ladder_aram_since") || Infinity);

// An import, restore or folder move under way holds settings and games that are not this user's yet
const sharing = () =>
  ladderAvailable() && !currentTransfer() && getSetting("ladder_enabled") === "true";

// The answer, or null when the server could not be reached
async function request(
  path: string,
  init: RequestInit,
  onTimeout?: () => void,
): Promise<Response | null> {
  const startedAt = performance.now();
  try {
    const response = await fetch(`${baseUrl()}${path}`, {
      method: "POST",
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    logNetwork("ladder", response.status, startedAt);
    return response;
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") onTimeout?.();
    // Tried again by the next start, game or timer
    logNetwork("ladder", "unreachable", startedAt);
    return null;
  }
}

let telemetryCheck: { until: number; ready: Promise<boolean> } | undefined;
let lastTelemetrySupport = false;
let supportsRawRecords = false;
let supportsCompletedItems = false;
let supportsItemTimes = false;
let supportsSkillOrder = false;
function ladderSupportsTelemetry(refresh = false): Promise<boolean> {
  if (refresh || !telemetryCheck || telemetryCheck.until <= Date.now()) {
    telemetryCheck = {
      until: Date.now() + 60_000,
      ready: request("/api/health", { method: "GET", cache: "no-store" }).then((response) => {
        if (!response?.ok) return !refresh && lastTelemetrySupport;
        supportsRawRecords = response.headers.get("Rift-Ladder-Raw-Records") === "1";
        supportsCompletedItems = response.headers.get("Rift-Ladder-Completed-Item") === "1";
        supportsItemTimes = response.headers.get("Rift-Ladder-Item-Times") === "1";
        supportsSkillOrder = response.headers.get("Rift-Ladder-Skill-Order") === "1";
        lastTelemetrySupport = response.headers.get("Rift-Ladder-Telemetry") === "runes,lobbies";
        return lastTelemetrySupport;
      }),
    };
  }
  return telemetryCheck.ready;
}

// Read-only and without the token
async function read<T>(
  path: string,
  period: LadderPeriod,
  mode: LadderMode,
  isValid: (body: unknown) => body is T,
  missingIsNull = false,
): Promise<T | null> {
  if (!ladderAvailable()) return null;
  const query = new URLSearchParams({ period, mode });
  const response = await request(`${path}?${query}`, { method: "GET" });
  if (missingIsNull && response?.status === 404) return null;
  if (!response?.ok) throw new Error("The ranking server did not answer");
  const body: unknown = await response.json();
  if (!isValid(body)) throw new Error("The ranking server sent an unexpected answer");
  return body;
}

// Null when this build has no server to read
export const fetchLeaderboard = (
  period: LadderPeriod,
  mode: LadderMode,
): Promise<Leaderboard | null> => read("/api/leaderboard", period, mode, isLeaderboard);

// Also null for a server that has no records yet
export async function fetchLadderRecords(
  period: LadderPeriod,
  mode: LadderMode,
): Promise<LadderRecords | null> {
  const body = await read("/api/records", period, mode, isLadderRecords, true);
  if (body) {
    for (const stat of LADDER_RECORD_STATS)
      body.records[stat] ??= body.accountRecords?.[stat] ?? [];
  }
  return body;
}

async function register(): Promise<string | null> {
  const response = await request("/api/register", {});
  if (response?.status !== 201) return null;
  const { token } = (await response.json()) as { token?: unknown };
  if (typeof token !== "string") return null;
  setSetting("ladder_token", token);
  return token;
}

// Games the server failed on wait some hours or for the next start: every try counts against the
// server's daily limit
const failed = new Set<number>();
// Games whose full stats are still being fetched: sent now, they would go out without them
const held = new Set<number>();
// The fetch has its own request timeouts; this only keeps a hold from lasting for good
const MAX_HOLD_MS = 5 * 60 * 1000;
// One timeout may be the connection's fault, a second one of the same game counts against it
const timedOut = new Set<number>();
// The server refuses this installation; asking again before the next start is pointless
let blocked = false;

async function send(): Promise<void> {
  if (!sharing() || blocked) return;
  const telemetry = await ladderSupportsTelemetry();
  let errorsInRow = 0;
  while (!blocked && sharing() && errorsInRow < LADDER_MAX_SERVER_ERRORS) {
    const since = Number(getSetting("ladder_since") || Date.now());
    // One more than the skipped ones, so a game ready to be sent is found if there is one
    const next = (recordsOnly: boolean) =>
      pendingLadderGames(
        since,
        failed.size + held.size + 1,
        aramSince(),
        recordsOnly,
        telemetry,
      ).find((id) => !failed.has(id) && !held.has(id));
    const fresh = next(false);
    const recordsOnly = fresh === undefined;
    const gameId = fresh ?? next(true);
    if (gameId === undefined) return;
    const token = getSetting("ladder_token") || (!recordsOnly && (await register()));
    // The switch may have been turned off while registering
    if (!token || !sharing()) return;
    // Read after the wait: a game deleted meanwhile is not sent
    const snapshotAt = Date.now();
    const upload = ladderMatch(gameId, telemetry);
    // Changed meanwhile: left unmarked, the next run looks again
    if (!upload) return;
    const response = await request(
      recordsOnly ? "/api/record-extras" : "/api/ingest",
      {
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(recordsOnly ? ladderRecordPatch(upload) : upload),
      },
      // A game that keeps timing out must not stay first in line
      () => (timedOut.has(gameId) ? failed : timedOut).add(gameId),
    );
    if (!response || !sharing() || getSetting("ladder_token") !== token) return;
    if (
      response.status === 400 &&
      telemetry &&
      upload.match.queueId === QUEUE_ID_ARAM &&
      !(await ladderSupportsTelemetry(true))
    )
      return;
    if (!sharing() || getSetting("ladder_token") !== token) return;
    blocked = response.status === 403;
    const action = ladderAction(response.status);
    if (action === "stop") return;
    if (action === "reset-token") {
      // The next attempt registers again
      setSetting("ladder_token", "");
      return;
    }
    if (action === "skip" || (recordsOnly && action === "rejected")) {
      failed.add(gameId);
      errorsInRow++;
      continue;
    }
    errorsInRow = 0;
    if (action === "rejected") console.warn("[ladder] the server refused a game");
    const recorded =
      telemetry && upload.match.queueId === QUEUE_ID_ARAM ? "recorded-runes" : "recorded";
    const requestId = response.headers.get("Rift-Ladder-Request-Id");
    const receipt =
      !recordsOnly &&
      action !== "rejected" &&
      requestId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)
        ? { requestId, result: action }
        : undefined;
    markLadderUpload(
      gameId,
      recordsOnly || action === "created" ? recorded : action,
      snapshotAt,
      receipt,
    );
  }
}

let sending: Promise<void> | null = null;
let pauseRawUntil = 0;
const deferRawRecords = () => leagueBusy() || getStatus() === "connecting";

async function sendRawRecords(): Promise<void> {
  if (
    !supportsRawRecords ||
    blocked ||
    deferRawRecords() ||
    !sharing() ||
    Date.now() < pauseRawUntil
  )
    return;
  const token = getSetting("ladder_token");
  if (!token) return;
  const since = Number(getSetting("ladder_since") || Date.now());
  const aram = aramSince();
  const consentCurrent = () =>
    sharing() &&
    getSetting("ladder_token") === token &&
    Number(getSetting("ladder_since")) === since &&
    aramSince() === aram;
  let itemsSince = Number(getSetting("ladder_completed_item_since"));
  // During a server rollback, don't mark a new timeline sent without its purchase.
  if (itemsSince && !supportsCompletedItems) return;
  if (supportsCompletedItems && !itemsSince) {
    itemsSince = Date.now();
    setSetting("ladder_completed_item_since", String(itemsSince));
  }
  // Item times came later: stored timelines become eligible once more to send them.
  let timesSince = Number(getSetting("ladder_item_times_since"));
  if (timesSince && !supportsItemTimes) return;
  if (supportsItemTimes && !timesSince) {
    timesSince = Date.now();
    setSetting("ladder_item_times_since", String(timesSince));
  }
  let skillsSince = Number(getSetting("ladder_skill_order_since"));
  if (skillsSince && !supportsSkillOrder) return;
  if (supportsSkillOrder && !skillsSince) {
    skillsSince = Date.now();
    setSetting("ladder_skill_order_since", String(skillsSince));
  }
  const resendSince = Math.max(itemsSince, timesSince, skillsSince);
  const missingCatalogs = new Set<string | null>();
  const pending = pendingRawLadderGames(since, aram, Date.now() - RETRY_EVERY_MS, resendSince);
  for (const { gameId } of pending) {
    if (deferRawRecords()) return;
    const game = rawLadderGame(since, aram, gameId, resendSince);
    if (!game) continue;
    let items: Awaited<ReturnType<typeof loadRecordItems>> = null;
    const needsCatalog = game.hasLive || itemsSince > 0;
    if (needsCatalog && !missingCatalogs.has(game.version)) {
      try {
        items = await loadRecordItems(game.version);
      } catch {
        // Timeline peaks can still be sent. Retry this patch once on the next pass.
        missingCatalogs.add(game.version);
      }
    }
    if (deferRawRecords() || !consentCurrent()) return;
    const current = rawLadderGame(since, aram, gameId, resendSince);
    if (
      !current ||
      current.uploaderPuuid !== game.uploaderPuuid ||
      current.version !== game.version
    )
      continue;
    const patch = ladderRawPatch(
      current,
      current.hasLive && items ? items.prices : null,
      itemsSince ? items?.completed : undefined,
      supportsItemTimes,
      supportsSkillOrder,
    );
    if (patch.participants.length > 0) {
      const response = await request("/api/raw-records", {
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(patch),
      });
      if (!consentCurrent()) return;
      if (response?.status === 403) {
        blocked = true;
        return;
      }
      if (response?.status === 429) {
        const header = response.headers.get("Retry-After");
        const delay =
          header === null
            ? 0
            : /^\d+$/.test(header)
              ? Number(header) * 1000
              : Date.parse(header) - Date.now();
        pauseRawUntil = Date.now() + (Number.isFinite(delay) && delay > 0 ? delay : RETRY_EVERY_MS);
        return;
      }
      if (!response?.ok) {
        markRawLadderAttempt(gameId, 0);
        // A rejected payload is specific to this match. The rest of the batch can still upload.
        if (response && ladderAction(response.status) === "rejected") continue;
        return;
      }
    }
    markRawLadderAttempt(gameId, needsCatalog && !items ? 0 : current.sourceAt);
  }
}

// One run at a time
export function sendPendingLadderGames(): Promise<void> {
  sending ??= send()
    .then(sendRawRecords)
    // The database can close under a waiting upload (quit, restore)
    .catch((err: unknown) => console.warn("[ladder] upload failed:", err))
    .finally(() => (sending = null));
  return sending;
}

// A just stored game the ranking is going to take: its full stats are worth waiting for
export function ladderAwaits(queueId: number, gameCreation: number): boolean {
  const since = Number(getSetting("ladder_since") || Date.now());
  const taken =
    MAYHEM_QUEUE_IDS.includes(queueId) ||
    (queueId === QUEUE_ID_ARAM && gameCreation >= aramSince());
  return sharing() && taken && gameCreation >= since;
}

// Keeps a game back until the returned release is called, which also sends what waits
export function holdLadderGame(gameId: number): () => void {
  held.add(gameId);
  const release = () => {
    clearTimeout(timer);
    if (held.delete(gameId)) void sendPendingLadderGames();
  };
  const timer = setTimeout(release, MAX_HOLD_MS);
  timer.unref();
  return release;
}

// Closing the notice without a button sends nothing and asks again next start
async function askOnce(win: BrowserWindow): Promise<void> {
  if (getSetting("ladder_notice_seen") === "true") return;
  await whenConfirmReady(win);
  const response = await confirm(win, {
    tone: "info",
    message: "Share your Mayhem and ARAM games with the online ranking?",
    detail: `From now on, the app can send each ARAM Mayhem and ARAM game you play to a public ranking at ${LADDER_SITE_URL}. A sent game holds the Riot IDs, player IDs and stats of all ten players, including recorded rune setups in normal ARAM. Games played before you agree are never sent. Live games shows your name, champion and game time. The server uses the region and match ID privately to count a shared lobby once. Turning sharing off in Settings → General stops future uploads. Games already sent stay on the ranking.`,
    buttons: ["Share games", "Don't share"],
    defaultId: 1,
    cancelId: -1,
  });
  if (response >= 0) setLadderEnabled(response === 0);
}

// Consent given before Live games existed: nothing is reported until the user has read about it
async function tellAboutLive(win: BrowserWindow): Promise<void> {
  if (getSetting("ladder_enabled") !== "true" || getSetting("ladder_live_notice") === "true")
    return;
  await whenConfirmReady(win);
  const response = await confirm(win, {
    tone: "info",
    message: "The online ranking now shows live games",
    detail: `While you are in an ARAM Mayhem or ARAM game, ${LADDER_SITE_URL} shows your name, champion and game time. The server uses the region and match ID privately to count a shared lobby once. Turning off sharing in Settings → General stops this.`,
    buttons: ["OK", "Stop sharing"],
    defaultId: 0,
    cancelId: -1,
  });
  if (response === 0) setSetting("ladder_live_notice", "true");
  if (response === 1) setLadderEnabled(false);
}

const LIVE_EVERY_MS = 60_000;
let liveSentAt = 0;

// Called on every recorder tick; one report a minute goes out. A lost one is not retried.
export async function sendLadderLive(game: {
  uploaderPuuid: string;
  championId: number;
  queueId: number;
  gameId: number;
  gameTime: number;
}): Promise<void> {
  if (blocked || Date.now() - liveSentAt < LIVE_EVERY_MS) return;
  if (!MAYHEM_QUEUE_IDS.includes(game.queueId) && game.queueId !== QUEUE_ID_ARAM) return;
  if (!sharing() || getSetting("ladder_live_notice") !== "true") return;
  // Without a token nothing was ever sent, and the server only shows players it knows
  const token = getSetting("ladder_token");
  if (!token) return;
  const account = ladderLiveAccount(game.uploaderPuuid);
  if (!account) return;
  const { gameId, ...report } = game;
  const lobby =
    account.platform &&
    LADDER_PLATFORMS.includes(account.platform) &&
    Number.isSafeInteger(gameId) &&
    gameId > 0
      ? { platform: account.platform, gameId }
      : undefined;
  liveSentAt = Date.now();
  const supported = await ladderSupportsTelemetry();
  if (
    !sharing() ||
    blocked ||
    getSetting("ladder_token") !== token ||
    !ladderLiveAccount(game.uploaderPuuid)
  )
    return;
  await request("/api/live", {
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...report, lobby: supported ? lobby : undefined }),
  });
}

export async function startLadder(win: BrowserWindow): Promise<void> {
  if (!ladderAvailable()) return;
  setInterval(() => void sendPendingLadderGames(), RETRY_EVERY_MS).unref();
  setInterval(() => {
    failed.clear();
    timedOut.clear();
  }, RETRY_FAILED_EVERY_MS).unref();
  // Consent given to an older version: ARAM games count from this first run on
  if (getSetting("ladder_enabled") === "true" && !getSetting("ladder_aram_since")) {
    setSetting("ladder_aram_since", String(Date.now()));
  }
  await askOnce(win);
  await tellAboutLive(win);
  await sendPendingLadderGames();
}
