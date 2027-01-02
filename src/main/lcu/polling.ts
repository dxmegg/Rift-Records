import { BrowserWindow } from "electron";
import {
  setStatus,
  connect,
  fetchGameflowPhase,
  friendlyErrorMessage,
  leagueBusy,
  refreshGameflowPhase,
} from "./connection";
import { currentTransfer } from "../activity";
import { backfillRunning, notifyGamesUpdated, syncGames } from "./backfill";
import { eogSocket, attachEogListener, stopEogListener } from "./capture";
import { sendLadderLive } from "../ladder";
import { currentGame, persistRecording, recordTick } from "./live";
import { connectSkips } from "../../shared/schedule";

let pollTimer: ReturnType<typeof setInterval> | null = null;

let connectTimer: ReturnType<typeof setInterval> | null = null;

let pollingStopped = false;

// Both timers are cleared before the connect loop starts again, so a restart
// can come from the poll or from a dropped socket without either one stacking a
// second interval on top of the one already running.
export function restartConnectLoop(win: BrowserWindow) {
  // A drop check can still be waiting on a request when the app shuts down, and
  // restarting the loop then would outlive the database it fetches into
  if (pollingStopped) return;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (connectTimer) {
    clearInterval(connectTimer);
    connectTimer = null;
  }
  startPolling(win, false);
}

const CONNECT_INTERVAL_MS = 5_000;

const POLL_INTERVAL_MS = 60_000;

// A sync can outlast the tick that scheduled the next one — the first one after
// a connect walks a whole history — and two of them racing would fetch and
// insert the same games twice over.
let syncing = false;

export function isSyncing(): boolean {
  return syncing;
}

let connectFailures = 0;
let ticksToSkip = 0;

function resetConnectBackoff() {
  connectFailures = 0;
  ticksToSkip = 0;
}

// Everything the poll does on a tick, also used for the first pass right after
// connecting. Errors are handled here rather than by the caller, so a failure
// costs a reconnect instead of the timers that drive the app. The message goes back for the
// Check button.
export async function pollTick(win: BrowserWindow): Promise<string | undefined> {
  if (pollingStopped) return;
  // Also the Check button: whoever presses it expects the next connect attempt right away
  resetConnectBackoff();

  // A socket that dropped on its own doesn't fail the poll, so without this the
  // instant capture would stay down for the rest of the session
  if (!eogSocket) {
    attachEogListener(win).catch(() => {
      // Next tick tries again
    });
  }

  // An import or a restore has the database: a later tick picks the games up
  const transfer = currentTransfer();
  if (transfer) return `Sync is paused while ${transfer} is running`;

  // A manual backfill is already covering everything this would fetch
  if (backfillRunning || syncing) return;

  syncing = true;
  try {
    const phase = await refreshGameflowPhase(win);
    if (pollingStopped) return;
    if (phase === null) {
      if (!eogSocket) restartConnectLoop(win);
      return "Could not read the League client phase";
    }
    if (leagueBusy()) return;
    await syncGames(win);
  } catch (err) {
    console.log("Poll fetch error:", err);
    // Only a client that stops answering is a lost connection; a failure in our own
    // code (e.g. a SQL error) must not flip the status to "disconnected" every tick
    if ((await fetchGameflowPhase()) === null) restartConnectLoop(win);
    return friendlyErrorMessage(err);
  } finally {
    syncing = false;
  }
}

export function startPolling(win: BrowserWindow, firstAttempt = true) {
  pollingStopped = false;
  if (connectTimer || pollTimer) return;
  if (!recorderTimer)
    recorderTimer = setInterval(async () => {
      await recordTick(
        () => pollingStopped,
        (gameId) => {
          if (!pollingStopped) notifyGamesUpdated(win, [], [gameId]);
        },
      );
      if (pollingStopped) return;
      const game = currentGame();
      if (game)
        void sendLadderLive(game).catch(() => {
          // A restore or shutdown may close the local database while the server is being checked.
        });
    }, RECORD_INTERVAL_MS);

  // Show "connecting" only on the very first attempt after app launch
  setStatus(firstAttempt ? "connecting" : "disconnected", win);

  // authenticate() shells out to PowerShell, which can take longer than a tick
  // on a busy machine. Without this, the slow tick and the one behind it both
  // go on to install a poll timer, and whichever loses the race runs on with
  // nothing left holding a handle to cancel it.
  let connecting = false;

  resetConnectBackoff();
  const timer = setInterval(async () => {
    if (connecting) return;
    if (ticksToSkip > 0) {
      ticksToSkip--;
      return;
    }
    connecting = true;
    try {
      await connect();
    } catch {
      if (connectTimer !== timer) return;
      // Client not found yet — after first attempt, show disconnected
      ticksToSkip = connectSkips(++connectFailures);
      if (firstAttempt) {
        firstAttempt = false;
        setStatus("disconnected", win);
      }
      return;
    } finally {
      connecting = false;
    }

    if (connectTimer !== timer || pollingStopped) return;
    setStatus("connected", win);
    clearInterval(timer);
    connectTimer = null;

    // Installed before the first sync runs, never after. The client answers
    // authenticate() from its command line the moment it starts, seconds before
    // its HTTP server is listening, so the first sync of a session is the one
    // most likely to fail — and a failure that happened before this line left
    // the app with no connect timer and no poll timer at all: still showing
    // "connected", never noticing another game, and never retrying the
    // post-game socket, until it was restarted by hand.
    pollTimer = setInterval(() => {
      void pollTick(win);
    }, POLL_INTERVAL_MS);

    // Subscribes to the post-game results and does the initial fetch
    void pollTick(win);
  }, CONNECT_INTERVAL_MS);
  connectTimer = timer;
}

export async function stopPolling(): Promise<void> {
  pollingStopped = true;
  if (recorderTimer) {
    clearInterval(recorderTimer);
    recorderTimer = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (connectTimer) {
    clearInterval(connectTimer);
    connectTimer = null;
  }
  stopEogListener();
  await persistRecording();
}

// ---- Recording your champion's stats during a game ----
//
// Runs in the main process so it works with the Live tab closed. It samples the same snapshot the tab
// shows, keeps the highest value of every stat and writes them to the database, so records like "most AP
// on Karthus" can be answered later. Sampling is every few seconds, so a buff that lasts less than that
// can slip through.

const RECORD_INTERVAL_MS = 3_000;

let recorderTimer: ReturnType<typeof setInterval> | null = null;
