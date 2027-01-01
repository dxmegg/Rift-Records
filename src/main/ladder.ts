// The online ARAM Mayhem and ARAM rankings: asks for consent once, then sends the games played after it,
// and reads the public leaderboard.
// The token and the sent match never go to a log.
import { setImmediate, setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { app, type BrowserWindow } from "electron";
import { retryAfterMs } from "../shared/bulk-download";
import { currentTransfer } from "./activity";
import { confirm, whenConfirmReady } from "./confirm";
import { getSetting, setSetting } from "./db";
import {
  freshLadderBatch,
  ladderLiveAccount,
  ladderMatch,
  ladderRecordPatch,
  markLadderUpload,
  markRawLadderAttempt,
  markRawLadderDenied,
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

const compress = promisify(gzip);
const BATCH_GAMES = 50;
const CATCH_UP_GAMES = 20;
const BATCH_RETRY_DELAY_MS = 1_000;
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

const consentMatches = (since: number, aram: number) =>
  sharing() && Number(getSetting("ladder_since")) === since && aramSince() === aram;

// The answer, or null when the server could not be reached
async function request(
  path: string,
  init: RequestInit,
  onTimeout?: () => void,
  timeout = TIMEOUT_MS,
): Promise<Response | null> {
  const startedAt = performance.now();
  try {
    const response = await fetch(`${baseUrl()}${path}`, {
      method: "POST",
      ...init,
      signal: AbortSignal.timeout(timeout),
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
let healthUnavailable = false;
let catchUpPending = false;
let uploadRetryAt = 0;
let freshRetryAt = 0;
let lastTelemetrySupport = false;
let supportsBatchIngest = false;
let supportsRawRecords = false;
let supportsRawBatch = false;
let supportsCompletedItems = false;
let supportsItemTimes = false;
let supportsSkillOrder = false;
function ladderSupportsTelemetry(refresh = false): Promise<boolean> {
  if (refresh || !telemetryCheck || telemetryCheck.until <= Date.now()) {
    telemetryCheck = {
      until: Date.now() + 60_000,
      ready: request("/api/health", { method: "GET", cache: "no-store" }).then((response) => {
        const wasUnavailable = healthUnavailable;
        healthUnavailable = !response || response.status === 429 || response.status >= 500;
        if (healthUnavailable) catchUpPending = true;
        if (wasUnavailable && !healthUnavailable) {
          failed.clear();
          timedOut.clear();
        }
        if (!response?.ok) return !refresh && lastTelemetrySupport;
        supportsBatchIngest = response.headers.get("Rift-Ladder-Batch-Ingest") === "1";
        supportsRawRecords = response.headers.get("Rift-Ladder-Raw-Records") === "1";
        supportsRawBatch = response.headers.get("Rift-Ladder-Raw-Records-Batch") === "1";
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
  if (response?.status === 429) pauseUploads(response);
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

function nextLadderGames(
  since: number,
  aram: number,
  count: number,
  recordsOnly: boolean,
  telemetry: boolean,
  newestFirst = false,
) {
  return pendingLadderGames(
    since,
    failed.size + held.size + count,
    aram,
    recordsOnly,
    telemetry,
    newestFirst,
  )
    .filter((id) => !failed.has(id) && !held.has(id))
    .slice(0, count);
}

function retryAt(response: Response): number {
  return Date.now() + retryAfterMs(response.headers.get("Retry-After"), RETRY_EVERY_MS);
}

function pauseUploads(response: Response): void {
  catchUpPending = true;
  uploadRetryAt = retryAt(response);
}

function pauseFreshUploads(response: Response): void {
  catchUpPending = true;
  freshRetryAt = retryAt(response);
}

async function send(telemetry: boolean): Promise<void> {
  if (!sharing() || blocked) return;
  const since = Number(getSetting("ladder_since") || Date.now());
  const aram = aramSince();
  const freshPaused = Date.now() < freshRetryAt;
  const backlog =
    catchUpPending && !freshPaused
      ? nextLadderGames(since, aram, CATCH_UP_GAMES, false, telemetry, true)
      : undefined;
  const recent = backlog?.length ? backlog : undefined;
  if (!recent && !freshPaused) catchUpPending = false;
  let errorsInRow = 0;
  while (!blocked && consentMatches(since, aram) && errorsInRow < LADDER_MAX_SERVER_ERRORS) {
    if (recent?.length === 0) {
      catchUpPending = false;
      return;
    }
    const count = supportsBatchIngest ? BATCH_GAMES : 1;
    const fresh = freshPaused
      ? []
      : (recent?.slice(0, count) ?? nextLadderGames(since, aram, count, false, telemetry));
    const recordsOnly = fresh.length === 0;
    const gameId = fresh[0] ?? nextLadderGames(since, aram, 1, true, telemetry)[0];
    if (gameId === undefined) return;
    const token = getSetting("ladder_token") || (!recordsOnly && (await register()));
    // The switch may have been turned off while registering.
    if (!token || !consentMatches(since, aram)) return;
    if (!recordsOnly && supportsBatchIngest) {
      const outcome = await sendFreshBatch(fresh, token, since, telemetry);
      if (outcome === "stop") return;
      if (outcome === "next") recent?.splice(0, fresh.length);
      continue;
    }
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
    if (!response || !consentMatches(since, aram) || getSetting("ladder_token") !== token) return;
    if (response.status === 429) {
      if (recordsOnly) pauseUploads(response);
      else pauseFreshUploads(response);
      return;
    }
    if (
      response.status === 400 &&
      telemetry &&
      upload.match.queueId === QUEUE_ID_ARAM &&
      !(await ladderSupportsTelemetry(true))
    )
      return;
    if (!consentMatches(since, aram) || getSetting("ladder_token") !== token) return;
    blocked = response.status === 403;
    const action = ladderAction(response.status);
    if (action === "stop") return;
    if (action === "reset-token") {
      // The next attempt registers again
      setSetting("ladder_token", "");
      return;
    }
    recent?.shift();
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
    const owned = action === "created" || response.headers.get("Rift-Ladder-Own-Match") === "1";
    const receipt =
      !recordsOnly && action !== "rejected" && receiptId(requestId)
        ? { requestId, result: owned ? ("created" as const) : ("duplicate" as const) }
        : undefined;
    markLadderUpload(gameId, recordsOnly || owned ? recorded : action, snapshotAt, receipt);
  }
}

let sending: Promise<void> | null = null;
let pauseRawUntil = 0;
const deferRawRecords = () => leagueBusy() || getStatus() === "connecting";

function rawEpochs() {
  return [
    Number(getSetting("ladder_completed_item_since")),
    Number(getSetting("ladder_item_times_since")),
    Number(getSetting("ladder_skill_order_since")),
  ] as const;
}

function hasPendingLadderUpload(): boolean {
  const since = Number(getSetting("ladder_since") || Date.now());
  const aram = aramSince();
  if (Date.now() >= freshRetryAt && nextLadderGames(since, aram, 1, false, false).length)
    return true;
  // Only a new match can register an installation. Updates need the existing token.
  if (!getSetting("ladder_token")) return false;
  if (nextLadderGames(since, aram, 1, true, true).length) return true;
  const now = Date.now();
  if (deferRawRecords() || now < pauseRawUntil) return false;
  const epochs = rawEpochs();
  // An existing timeline can become eligible again when the server adds a new field.
  const discover = epochs.some((epoch) => !epoch);
  return (
    pendingRawLadderGames(since, aram, now - RETRY_EVERY_MS, discover ? now : Math.max(...epochs))
      .length > 0
  );
}

function rawUploadSupport() {
  let [itemsSince, timesSince, skillsSince] = rawEpochs();
  // During a server rollback, keep newer fields eligible for a later pass.
  if (
    (itemsSince && !supportsCompletedItems) ||
    (timesSince && !supportsItemTimes) ||
    (skillsSince && !supportsSkillOrder)
  )
    return null;
  if (supportsCompletedItems && !itemsSince) {
    itemsSince = Date.now();
    setSetting("ladder_completed_item_since", String(itemsSince));
  }
  if (supportsItemTimes && !timesSince) {
    timesSince = Date.now();
    setSetting("ladder_item_times_since", String(timesSince));
  }
  if (supportsSkillOrder && !skillsSince) {
    skillsSince = Date.now();
    setSetting("ladder_skill_order_since", String(skillsSince));
  }
  return { itemsSince, resendSince: Math.max(itemsSince, timesSince, skillsSince) };
}

const receiptId = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

type RawPatch = Awaited<ReturnType<typeof ladderRawPatch>>;
type BatchGame = NonNullable<ReturnType<typeof ladderMatch>> & { raw?: RawPatch };

async function sendFreshBatch(
  ids: readonly number[],
  token: string,
  since: number,
  telemetry: boolean,
) {
  const aram = aramSince();
  const consentCurrent = () => consentMatches(since, aram) && getSetting("ladder_token") === token;
  const rawSupport = supportsRawRecords && !deferRawRecords() ? rawUploadSupport() : null;
  const resendSince = rawSupport?.resendSince ?? 0;
  const before = freshLadderBatch(ids, since, aram, resendSince);
  const games: BatchGame[] = [];
  const completedRaw = new Map<number, number>();
  const missingCatalogs = new Set<string>();
  const snapshotAt = Date.now();

  for (const id of ids) {
    await setImmediate();
    if (!consentCurrent()) return "stop";
    const source = before.get(id);
    if (!source || held.has(id)) continue;
    const upload = ladderMatch(id, telemetry);
    if (!upload) continue;
    const game: BatchGame = upload;
    if (rawSupport && source.sourceAt && !deferRawRecords()) {
      const needsCatalog = source.hasLive || rawSupport.itemsSince > 0;
      let items: Awaited<ReturnType<typeof loadRecordItems>> = null;
      if (needsCatalog && !missingCatalogs.has(source.version)) {
        try {
          items = await loadRecordItems(source.version);
        } catch {
          // Send available timeline fields and leave purchases eligible for a later pass.
          missingCatalogs.add(source.version);
        }
      }
      if (!consentCurrent()) return "stop";
      if (!deferRawRecords()) {
        const raw = await ladderRawPatch(
          source,
          source.hasLive && items ? items.prices : null,
          rawSupport.itemsSince ? items?.completed : undefined,
          supportsItemTimes,
          supportsSkillOrder,
        );
        if (
          raw.participants.every((p) =>
            game.match.participants.some((member) => member.puuid === p.puuid),
          )
        ) {
          if (raw.participants.length) game.raw = raw;
          if (!needsCatalog || items) completedRaw.set(id, source.sourceAt);
        }
      }
    }
    games.push(game);
  }

  if (!games.length) return "stop";
  const packed = await compress(JSON.stringify({ games }));
  const stillMatches = ({ match, uploaderPuuid }: BatchGame, eligible: typeof before) => {
    const row = eligible.get(match.gameId);
    return (
      row &&
      row.uploaderPuuid === uploaderPuuid &&
      row.platform === match.platform &&
      row.version === match.gameVersion &&
      row.duration === match.gameDuration &&
      row.roster === JSON.stringify(match.participants.map((p) => p.puuid))
    );
  };
  const init = {
    headers: {
      "content-type": "application/json",
      "content-encoding": "gzip",
      authorization: `Bearer ${token}`,
    },
    body: new Uint8Array(packed),
  };
  let timedOut = false;
  let response: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!consentCurrent()) return "stop";
    const current = freshLadderBatch(ids, since, aram, resendSince);
    if (games.some((game) => held.has(game.match.gameId) || !stillMatches(game, current))) {
      return "stop";
    }
    response = await request(
      "/api/ingest",
      init,
      () => {
        timedOut = true;
      },
      45_000,
    );
    if (response?.status !== 503 || attempt === 1) break;
    await sleep(BATCH_RETRY_DELAY_MS);
  }
  if (!consentCurrent()) return "stop";
  // A timeout or server error on one match must not pin the whole batch.
  if (
    timedOut ||
    response?.status === 400 ||
    response?.status === 413 ||
    (response?.status ?? 0) >= 500
  ) {
    supportsBatchIngest = false;
    return "legacy";
  }
  if (!response) return "stop";
  if (response.status === 429) {
    pauseFreshUploads(response);
    return "stop";
  }
  if (response.status === 401) setSetting("ladder_token", "");
  if (response.status === 403) blocked = true;
  if (!response.ok) return "stop";

  const body = await response.json();
  if (
    !consentCurrent() ||
    !body ||
    typeof body !== "object" ||
    !("games" in body) ||
    !Array.isArray(body.games) ||
    body.games.length !== games.length
  )
    return "stop";
  const saved = body.games as {
    gameId?: unknown;
    platform?: unknown;
    status?: unknown;
    requestId?: unknown;
    owned?: unknown;
  }[];
  if (
    saved.some(
      (row, i) =>
        !row ||
        !["created", "duplicate", "limited", "rejected"].includes(String(row.status)) ||
        (row.status !== "rejected" &&
          (row.gameId !== games[i].match.gameId || row.platform !== games[i].match.platform)),
    )
  ) {
    return "stop";
  }

  let limited = false;
  let retryIndividually = false;
  const stillEligible = freshLadderBatch(ids, since, aram, resendSince);
  for (const [index, game] of games.entries()) {
    const { match } = game;
    const result = saved[index];
    const id = match.gameId;
    if (result.status === "limited") {
      limited = true;
      continue;
    }
    if (!stillMatches(game, stillEligible)) continue;
    if (result.status === "rejected") {
      // The optional timeline may have failed validation. Try the score by itself.
      retryIndividually = true;
      continue;
    }
    if (result.status !== "created" && result.status !== "duplicate") return "stop";
    const recorded = telemetry && match.queueId === QUEUE_ID_ARAM ? "recorded-runes" : "recorded";
    const owned = result.status === "created" || result.owned === true;
    const receipt = receiptId(result.requestId)
      ? {
          requestId: result.requestId,
          result: owned ? ("created" as const) : ("duplicate" as const),
        }
      : undefined;
    markLadderUpload(id, owned ? recorded : "duplicate", snapshotAt, receipt);
    const rawDone = completedRaw.get(id);
    if (result.status === "created" && rawDone !== undefined) markRawLadderAttempt(id, rawDone);
  }
  if (limited) {
    pauseFreshUploads(response);
    return "stop";
  }
  if (retryIndividually) {
    supportsBatchIngest = false;
    return "legacy";
  }
  return "next";
}

function rawUploadAccepted(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  if ("outcome" in result) return result.outcome === "applied" || result.outcome === "unchanged";
  // Older Workers use a zero count for both a replay and a denied patch.
  return "updated" in result && typeof result.updated === "number" && result.updated > 0;
}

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
  const consentCurrent = () => consentMatches(since, aram) && getSetting("ladder_token") === token;
  const support = rawUploadSupport();
  if (!support) return;
  const { itemsSince, resendSince } = support;
  const active = () => consentCurrent() && !deferRawRecords();
  const sameMatch = (game: NonNullable<ReturnType<typeof rawLadderGame>>) => {
    const latest = rawLadderGame(since, aram, game.gameId, resendSince);
    return latest?.signature === game.signature;
  };
  const rawHeaders = { "content-type": "application/json", authorization: `Bearer ${token}` };
  const pauseOnFailure = (response: Response | null) => {
    if (response?.status === 403) {
      blocked = true;
      return true;
    }
    if (response?.status !== 429) return false;
    pauseRawUntil = retryAt(response);
    return true;
  };
  const missingCatalogs = new Set<string | null>();
  const pending = pendingRawLadderGames(since, aram, Date.now() - RETRY_EVERY_MS, resendSince);
  const uploads: {
    patch: RawPatch;
    game: NonNullable<ReturnType<typeof rawLadderGame>>;
    doneAt: number;
  }[] = [];
  for (const { gameId } of pending) {
    if (!active()) return;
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
    if (!active()) return;
    const current = rawLadderGame(since, aram, gameId, resendSince);
    if (
      !current ||
      current.uploaderPuuid !== game.uploaderPuuid ||
      current.version !== game.version
    )
      continue;
    const patch = await ladderRawPatch(
      current,
      current.hasLive && items ? items.prices : null,
      itemsSince ? items?.completed : undefined,
      supportsItemTimes,
      supportsSkillOrder,
    );
    if (!active()) return;
    const roster = JSON.parse(current.roster) as string[];
    if (!sameMatch(current) || !patch.participants.every((p) => roster.includes(p.puuid))) continue;
    const doneAt = needsCatalog && !items ? 0 : current.sourceAt;
    if (patch.participants.length > 0) {
      uploads.push({ patch, game: current, doneAt });
    } else {
      markRawLadderAttempt(gameId, doneAt);
    }
  }
  if (!uploads.length) return;
  if (supportsRawBatch && uploads.length > 1) {
    const packed = await compress(JSON.stringify({ games: uploads.map(({ patch }) => patch) }));
    if (!active()) return;
    if (uploads.every(({ game }) => sameMatch(game))) {
      const response = await request("/api/raw-records", {
        headers: { ...rawHeaders, "content-encoding": "gzip" },
        body: new Uint8Array(packed),
      });
      if (!consentCurrent() || pauseOnFailure(response)) return;
      if (response?.ok) {
        const body: unknown = await response.json();
        if (
          !consentCurrent() ||
          !body ||
          typeof body !== "object" ||
          !("games" in body) ||
          !Array.isArray(body.games) ||
          body.games.length !== uploads.length
        )
          return;
        const results = body.games as {
          status?: unknown;
          outcome?: unknown;
          updated?: unknown;
          gameId?: unknown;
          platform?: unknown;
        }[];
        if (
          results.some(
            (result, index) =>
              !result ||
              (result.status !== "rejected" &&
                (result.status !== "updated" ||
                  result.gameId !== uploads[index].patch.gameId ||
                  result.platform !== uploads[index].patch.platform)),
          )
        )
          return;
        for (const [index, { patch, game, doneAt }] of uploads.entries()) {
          if (!sameMatch(game)) continue;
          const result = results[index];
          if (
            result.outcome === "denied" &&
            result.gameId === patch.gameId &&
            result.platform === patch.platform
          ) {
            markRawLadderDenied(patch.gameId, game.signature);
            continue;
          }
          markRawLadderAttempt(
            patch.gameId,
            result.status === "updated" && rawUploadAccepted(result) ? doneAt : 0,
          );
        }
        return;
      }
      if (response?.status !== 400 && response?.status !== 404 && response?.status !== 413) {
        for (const { patch } of uploads) markRawLadderAttempt(patch.gameId, 0);
        return;
      }
      supportsRawBatch = false;
    }
  }
  for (const { patch, game, doneAt } of uploads) {
    if (!active()) return;
    if (!sameMatch(game)) continue;
    const response = await request("/api/raw-records", {
      headers: rawHeaders,
      body: JSON.stringify(patch),
    });
    if (!consentCurrent() || pauseOnFailure(response)) return;
    if (!response?.ok && response?.status !== 409) {
      if (!sameMatch(game)) continue;
      markRawLadderAttempt(patch.gameId, 0);
      if (response && ladderAction(response.status) === "rejected") continue;
      return;
    }
    const result: unknown = await response.json().catch(() => null);
    if (!consentCurrent()) return;
    if (!sameMatch(game)) continue;
    if (
      response.status === 409 &&
      result &&
      typeof result === "object" &&
      "outcome" in result &&
      result.outcome === "denied"
    ) {
      markRawLadderDenied(patch.gameId, game.signature);
    } else {
      markRawLadderAttempt(patch.gameId, rawUploadAccepted(result) ? doneAt : 0);
    }
  }
}

// One run at a time
export function sendPendingLadderGames(): Promise<void> {
  sending ??= Promise.resolve()
    .then(async () => {
      if (!sharing() || blocked || Date.now() < uploadRetryAt) return;
      if (
        !healthUnavailable &&
        (!telemetryCheck || telemetryCheck.until <= Date.now()) &&
        !hasPendingLadderUpload()
      )
        return;
      const telemetry = await ladderSupportsTelemetry();
      if (healthUnavailable) return;
      await send(telemetry);
      if (Date.now() >= uploadRetryAt) await sendRawRecords();
    })
    // The database can close under a waiting upload (quit, restore)
    .catch((err: unknown) =>
      console.warn("[ladder] upload failed:", err instanceof Error ? err.name : "unknown"),
    )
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
  catchUpPending = true;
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
  void sendPendingLadderGames();
}
