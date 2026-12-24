// The online ARAM Mayhem ranking: asks for consent once, then sends the games played after it,
// and reads the public leaderboard.
// The token and the sent match never go to a log.
import { app, type BrowserWindow } from "electron";
import { confirm, whenConfirmReady } from "./confirm";
import { getSetting, setSetting } from "./db";
import { ladderMatch, markLadderUpload, pendingLadderGames } from "./db/ladder";
import { logNetwork } from "./logger";
import {
  ladderAction,
  isLeaderboard,
  LADDER_BASE_URL,
  LADDER_MAX_SERVER_ERRORS,
  LADDER_RELEASED,
  type Leaderboard,
  type LadderMode,
  type LadderPeriod,
} from "../shared/ladder";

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
  if (on) setSetting("ladder_since", String(Date.now()));
}

const sharing = () => ladderAvailable() && getSetting("ladder_enabled") === "true";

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

// Read-only and without the token. Null when this build has no server to read
export async function fetchLeaderboard(
  period: LadderPeriod,
  mode: LadderMode,
): Promise<Leaderboard | null> {
  if (!ladderAvailable()) return null;
  const query = new URLSearchParams({ period, mode });
  const response = await request(`/api/leaderboard?${query}`, { method: "GET" });
  if (!response?.ok) throw new Error("The ranking server did not answer");
  const body: unknown = await response.json();
  if (!isLeaderboard(body)) throw new Error("The ranking server sent an unexpected answer");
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
// One timeout may be the connection's fault, a second one of the same game counts against it
const timedOut = new Set<number>();
// The server refuses this installation; asking again before the next start is pointless
let blocked = false;

async function send(): Promise<void> {
  let errorsInRow = 0;
  while (!blocked && sharing() && errorsInRow < LADDER_MAX_SERVER_ERRORS) {
    const since = Number(getSetting("ladder_since") || Date.now());
    // One more than the failed ones, so a game that never failed is found if there is one
    const gameId = pendingLadderGames(since, failed.size + 1).find((id) => !failed.has(id));
    if (gameId === undefined) return;
    const token = getSetting("ladder_token") || (await register());
    // The switch may have been turned off while registering
    if (!token || !sharing()) return;
    // Read after the wait: a game deleted meanwhile is not sent
    const upload = ladderMatch(gameId);
    // Changed meanwhile: left unmarked, the next run looks again
    if (!upload) return;
    const response = await request(
      "/api/ingest",
      {
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(upload),
      },
      // A game that keeps timing out must not stay first in line
      () => (timedOut.has(gameId) ? failed : timedOut).add(gameId),
    );
    if (!response) return;
    blocked = response.status === 403;
    const action = ladderAction(response.status);
    if (action === "stop") return;
    if (action === "reset-token") {
      // The next attempt registers again
      setSetting("ladder_token", "");
      return;
    }
    if (action === "skip") {
      failed.add(gameId);
      errorsInRow++;
      continue;
    }
    errorsInRow = 0;
    if (action === "rejected") console.warn("[ladder] the server refused a game");
    markLadderUpload(gameId, action);
  }
}

let sending: Promise<void> | null = null;

// One run at a time
export function sendPendingLadderGames(): Promise<void> {
  sending ??= send()
    // The database can close under a waiting upload (quit, restore)
    .catch((err: unknown) => console.warn("[ladder] upload failed:", err))
    .finally(() => (sending = null));
  return sending;
}

// Closing the notice without a button sends nothing and asks again next start
async function askOnce(win: BrowserWindow): Promise<void> {
  if (getSetting("ladder_notice_seen") === "true") return;
  await whenConfirmReady(win);
  const response = await confirm(win, {
    tone: "info",
    message: "Share your Mayhem games with the online ranking?",
    detail: `From now on, the app can send each ARAM Mayhem game you play to a public ranking at ${LADDER_BASE_URL}, where anyone can see it. A sent game holds the Riot IDs, player IDs and stats of all ten players. Games played before you agree are never sent. You can turn this off in Settings → General; games already sent stay on the ranking.`,
    buttons: ["Share games", "Don't share"],
    defaultId: 1,
    cancelId: -1,
  });
  if (response >= 0) setLadderEnabled(response === 0);
}

export async function startLadder(win: BrowserWindow): Promise<void> {
  if (!ladderAvailable()) return;
  setInterval(() => void sendPendingLadderGames(), RETRY_EVERY_MS);
  setInterval(() => {
    failed.clear();
    timedOut.clear();
  }, RETRY_FAILED_EVERY_MS);
  await askOnce(win);
  await sendPendingLadderGames();
}
