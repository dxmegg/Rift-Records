import crypto from "crypto";
import fs from "fs";
import path from "path";
import { dialog } from "electron";
import * as db from "./db";
import { getDiagnostics } from "./diagnostics";
import { getLogsDir, logNetwork, onErrorLogged } from "./logger";
import { redact } from "../shared/log-format";
import { PROXY_BASE_URL } from "../shared/proxy";
import { errorReportDue, REPORT_MAX_BYTES, sanitizeLog, tailLines } from "../shared/report-format";

// Diagnostic reports for the author. Never in a report: Riot IDs, puuids, game ids, tokens, the
// Windows user name. On by default; the first start tells the user and offers to turn it off.

const LOG_FILES = ["errors", "app", "network", "performance"] as const;
const RECENT_GAMES = 10;

interface RecentGame {
  queueId: number;
  mode: string;
  patch: string | null;
  seconds: number;
  championId: number;
  win: boolean;
  remake: boolean;
  timeline: boolean;
}

export const reportsEnabled = (): boolean => db.getSetting("report_enabled") !== "false";

function installId(): string {
  let id = db.getSetting("report_install_id");
  if (!id) {
    id = crypto.randomUUID();
    db.setSetting("report_install_id", id);
  }
  return id;
}

// Our own row of each game only: player_stats never holds the other nine players
function recentGames(): RecentGame[] {
  const rows = db
    .getDatabase()
    .prepare(
      `SELECT g.queue_id AS queueId, g.game_mode AS mode, g.game_version AS patch,
              g.game_duration AS seconds, s.champion_id AS championId, s.win AS win,
              g.is_remake AS remake,
              COALESCE(t.frame_count > 0 AND t.fetch_error IS NULL, 0) AS timeline
         FROM games g
         JOIN player_stats s ON s.game_id = g.game_id
         LEFT JOIN match_timeline_status t ON t.game_id = g.game_id
        ORDER BY g.game_creation DESC LIMIT ${RECENT_GAMES}`,
    )
    .all() as (Omit<RecentGame, "win" | "remake" | "timeline"> & {
    win: number;
    remake: number;
    timeline: number;
  })[];
  return rows.map((r) => ({
    ...r,
    win: r.win === 1,
    remake: r.remake === 1,
    timeline: r.timeline === 1,
  }));
}

async function buildReport(reason: string): Promise<string> {
  const d = await getDiagnostics(false);
  const share = REPORT_MAX_BYTES / (LOG_FILES.length + 2);
  const logs: Record<string, string> = {};
  for (const name of LOG_FILES) {
    try {
      const text = fs.readFileSync(path.join(getLogsDir(), `${name}.log`), "utf8");
      logs[name] = sanitizeLog(redact(tailLines(text, share)));
    } catch {
      // No such log yet: nothing happened worth reporting
    }
  }
  return JSON.stringify({
    reason,
    installId: installId(),
    app: d.appVersion,
    installed: d.installed,
    system: d.system,
    runtime: d.runtime,
    client: d.clientVersion,
    schema: d.schemaVersion,
    games: d.games,
    dbBytes: d.dbBytes,
    freeBytes: d.freeBytes,
    recentGames: recentGames(),
    logs,
  });
}

let lastSentAt = 0;

export async function sendReport(reason: "start" | "error" | "manual"): Promise<boolean> {
  if (reason !== "manual" && !reportsEnabled()) return false;
  const startedAt = performance.now();
  // Set before the attempt: a failing server must not turn every error into a request
  lastSentAt = Date.now();
  try {
    const response = await fetch(`${PROXY_BASE_URL}/logs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: await buildReport(reason),
      signal: AbortSignal.timeout(15_000),
    });
    logNetwork("report", response.status, startedAt);
    return response.ok;
  } catch {
    // No retry: the next start, error or button press tries again
    logNetwork("report", "unreachable", startedAt);
    return false;
  }
}

// First start of a version that sends reports: say so once, and let the user turn it off
async function tellOnce(): Promise<void> {
  if (db.getSetting("report_notice_seen") === "true") return;
  db.setSetting("report_notice_seen", "true");
  const { response } = await dialog.showMessageBox({
    type: "info",
    title: "Diagnostic reports",
    message: "Rift Records sends diagnostic reports to its author",
    detail:
      "A report holds app and Windows versions, error logs, database size and the champion, mode, result and length of your last 10 games. It never holds Riot IDs, player names or your Windows user name. You can turn this off in Settings → Diagnostics.",
    buttons: ["OK", "Turn off"],
    defaultId: 0,
    cancelId: 0,
  });
  if (response === 1) db.setSetting("report_enabled", "false");
}

export async function startReports(): Promise<void> {
  onErrorLogged(() => {
    if (!errorReportDue(lastSentAt, Date.now())) return;
    void sendReport("error");
  });
  await tellOnce();
  await sendReport("start");
}
