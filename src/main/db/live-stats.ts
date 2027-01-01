import { gunzipSync, gzipSync } from "node:zlib";
import { db } from "../db";
import { invalidateDashboardCache } from "./dashboard-cache";
import { applyQueueFilter, EXCLUDED_STATS_SQL } from "./filters";
import { applyEogTelemetry, applySummaryPositions, getEogBlock } from "./eog";
import { applyRuneSummary } from "./rune-evidence";
import { backfillScores } from "./scoring";
import { stripEogSecrets, withGameEnd } from "../../shared/eog";
import { QUEUE_ID_MAYHEM_CUSTOM } from "../../shared/queues";
import type {
  LiveStatRecord,
  StoredLiveBody,
  StoredLiveGame,
  PostGameRecord,
} from "../../shared/api";

export interface LiveStatRecording {
  gameId: number;
  puuid: string;
  championId: number | null;
  championName: string;
  queueId: number | null;
  peaks: Record<string, number>;
  finals: Record<string, number>;
}

// Upserts, so the checkpoints taken during a game and the final write all land on the same rows
export function saveLiveStatPeaks(rec: LiveStatRecording): void {
  const stmt = db.prepare(`
    INSERT INTO live_stat_peaks
      (game_id, puuid, champion_id, champion_name, queue_id, stat, peak, final, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(game_id, puuid, stat) DO UPDATE SET
      champion_id = excluded.champion_id,
      champion_name = excluded.champion_name,
      queue_id = excluded.queue_id,
      peak = excluded.peak,
      final = excluded.final,
      recorded_at = excluded.recorded_at
  `);
  const now = Date.now();
  db.transaction(() => {
    for (const [stat, peak] of Object.entries(rec.peaks)) {
      stmt.run(
        rec.gameId,
        rec.puuid,
        rec.championId,
        rec.championName,
        rec.queueId,
        stat,
        peak,
        rec.finals[stat] ?? peak,
        now,
      );
    }
  })();
}

// One row per game, overwritten by every checkpoint so the last write is the final state
export function saveLiveGameData(
  gameId: number,
  puuid: string,
  data: StoredLiveBody,
  final = false,
): void {
  const payload = gzipSync(JSON.stringify(data), { level: final ? 6 : 1 });
  writeLiveGameData(gameId, puuid, Math.round(data.snapshot.game?.timeSec ?? 0), payload);
  if (final) invalidateDashboardCache();
}

function writeLiveGameData(gameId: number, puuid: string, duration: number, payload: Buffer): void {
  db.prepare(
    `INSERT INTO live_game_data (game_id, puuid, duration_s, payload, recorded_at)
   VALUES (?, ?, ?, ?, ?)
   ON CONFLICT(game_id, puuid) DO UPDATE SET
     duration_s = excluded.duration_s,
     payload = excluded.payload,
     recorded_at = excluded.recorded_at`,
  ).run(gameId, puuid, duration, payload, Date.now());
}

export function saveLiveRecording(
  rec: LiveStatRecording,
  duration: number,
  payload: Buffer,
  final: boolean,
): void {
  db.transaction(() => {
    saveLiveStatPeaks(rec);
    writeLiveGameData(rec.gameId, rec.puuid, duration, payload);
  })();
  if (final) invalidateDashboardCache();
}

export function getLiveGameData(
  gameId: number,
  eog?: ReturnType<typeof getEogBlock>,
): StoredLiveGame | null {
  const row = db
    .prepare(
      "SELECT duration_s, payload, recorded_at FROM live_game_data WHERE game_id = ? ORDER BY recorded_at DESC LIMIT 1",
    )
    .get(gameId) as { duration_s: number; payload: Buffer; recorded_at: number } | undefined;
  if (!row) return null;
  const data = JSON.parse(gunzipSync(row.payload).toString("utf8")) as StoredLiveBody;
  data.snapshot.events = withGameEnd(
    data.snapshot.events,
    eog === undefined ? getEogBlock(gameId) : eog,
  );
  return { ...data, gameId, durationSec: row.duration_s, recordedAt: row.recorded_at };
}

// The best value of every stat, with the game and champion it happened on. Filter to one champion to
// answer "most AP I ever had on Karthus", or to one stat for a single record.
export function getStatRecords(filters?: {
  championId?: number;
  stat?: string;
  queueId?: number;
  excludeGameId?: number;
}): LiveStatRecord[] {
  // Recordings of accounts switched off in Settings stay out
  const where: string[] = [
    "puuid NOT IN (SELECT puuid FROM summoner WHERE puuid NOT IN (SELECT puuid FROM visible_summoner))",
    `EXISTS (SELECT 1 FROM games g WHERE g.game_id = live_stat_peaks.game_id AND
      g.is_remake = 0 AND g.queue_id NOT IN (${EXCLUDED_STATS_SQL}))`,
  ];
  const params: (string | number)[] = [];
  if (filters?.championId != null) {
    where.push("champion_id = ?");
    params.push(filters.championId);
  }
  if (filters?.stat) {
    where.push("stat = ?");
    params.push(filters.stat);
  }
  // A single queue or a mode scope; without one every mode counts
  if (filters?.queueId != null) applyQueueFilter(where, params, filters.queueId, "live_stat_peaks");
  if (filters?.excludeGameId != null) {
    where.push("game_id <> ?");
    params.push(filters.excludeGameId);
  }
  // With MAX() in the select list SQLite returns the other columns from the row that holds the maximum
  return db
    .prepare(
      `SELECT stat, MAX(peak) AS peak, game_id AS gameId, champion_id AS championId,
              champion_name AS championName, recorded_at AS recordedAt
       FROM live_stat_peaks
       WHERE ${where.join(" AND ")}
       GROUP BY stat
       ORDER BY stat`,
    )
    .all(...params) as LiveStatRecord[];
}

// Every stat recorded for one game, for the post-game summary
export function getGameStatPeaks(gameId: number): Array<{
  stat: string;
  peak: number;
  final: number;
}> {
  return db
    .prepare("SELECT stat, peak, final FROM live_stat_peaks WHERE game_id = ? ORDER BY stat")
    .all(gameId) as Array<{ stat: string; peak: number; final: number }>;
}

export function savePostGameData(gameId: number, puuid: string, kind: string, data: unknown): void {
  db.prepare(
    `INSERT INTO post_game_data (game_id, puuid, kind, payload, recorded_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(game_id, puuid, kind) DO UPDATE SET
       payload = excluded.payload,
       recorded_at = excluded.recorded_at`,
  ).run(
    gameId,
    puuid,
    kind,
    gzipSync(JSON.stringify(kind === "eog" ? stripEogSecrets(data) : data)),
    Date.now(),
  );
  if (kind === "eog") {
    applyEogTelemetry(gameId);
    // The healing and shielding it fills in count towards the score
    backfillScores([gameId]);
    invalidateDashboardCache();
  }
  // The position decides how farm counts towards the score
  if (kind === "sgp_summary") {
    const runes = applyRuneSummary(gameId, data);
    const positions = applySummaryPositions(gameId);
    if (positions) backfillScores([gameId]);
    if (positions || runes) invalidateDashboardCache();
  }
}

// Whole answers and files: large, so they stay out of what a match page gets as post-game data.
// Views that need one read it with getGameExtra.
const STORED_ONLY = "('sgp_summary', 'match_v5', 'rofl', 'highlights', 'champ_select')";

// Filed under the account that owns the stored game; a game that isn't stored gets nothing
export function saveGameExtra(gameId: number, kind: string, data: unknown): void {
  const puuid = db.prepare("SELECT puuid FROM games WHERE game_id = ?").pluck().get(gameId) as
    | string
    | undefined;
  if (puuid !== undefined) savePostGameData(gameId, puuid, kind, data);
}

export function getGameExtra(gameId: number, kind: string): unknown {
  const payload = db
    .prepare("SELECT payload FROM post_game_data WHERE game_id = ? AND kind = ? LIMIT 1")
    .pluck()
    .get(gameId, kind) as Buffer | undefined;
  return payload ? JSON.parse(gunzipSync(payload).toString("utf8")) : null;
}

export function hasGameExtra(gameId: number, kind: string): boolean {
  return !!db
    .prepare("SELECT 1 FROM post_game_data WHERE game_id = ? AND kind = ? LIMIT 1")
    .get(gameId, kind);
}

// Own games the match history service can answer for that have no summary stored yet
export function listGamesMissingSummary(): Array<{ game_id: number; game_creation: number }> {
  return db
    .prepare(
      `SELECT g.game_id, g.game_creation FROM games g
       WHERE g.source != 'search-import' AND g.queue_id != ${QUEUE_ID_MAYHEM_CUSTOM}
         AND NOT EXISTS (SELECT 1 FROM post_game_data p
                         WHERE p.game_id = g.game_id AND p.kind = 'sgp_summary')
       ORDER BY g.game_creation DESC LIMIT 5000`,
    )
    .all() as Array<{ game_id: number; game_creation: number }>;
}

// Everything captured after one game except the large end-of-game block, keyed by kind
export function getPostGameKinds(gameId: number): Record<string, unknown> {
  const rows = db
    .prepare(
      `SELECT kind, payload FROM post_game_data
       WHERE game_id = ? AND kind <> 'eog' AND kind NOT IN ${STORED_ONLY} ORDER BY recorded_at`,
    )
    .all(gameId) as Array<{ kind: string; payload: Buffer }>;
  return Object.fromEntries(
    rows.map((row) => [row.kind, JSON.parse(gunzipSync(row.payload).toString("utf8"))]),
  );
}

// The newest games that have anything captured, newest game first
export function getRecentPostGameData(limit = 3): PostGameRecord[] {
  const rows = db
    .prepare(
      `SELECT game_id, kind, payload, recorded_at FROM post_game_data
       WHERE game_id IN (
         SELECT DISTINCT game_id FROM post_game_data WHERE kind NOT IN ${STORED_ONLY}
         ORDER BY game_id DESC LIMIT ?
       ) AND kind NOT IN ${STORED_ONLY}
       ORDER BY game_id DESC, kind`,
    )
    .all(limit) as Array<{ game_id: number; kind: string; payload: Buffer; recorded_at: number }>;
  const games = new Map<number, PostGameRecord>();
  for (const row of rows) {
    const game = games.get(row.game_id) ?? { gameId: row.game_id, recordedAt: 0, data: {} };
    game.recordedAt = Math.max(game.recordedAt, row.recorded_at);
    game.data[row.kind] = JSON.parse(gunzipSync(row.payload).toString("utf8"));
    games.set(row.game_id, game);
  }
  return [...games.values()];
}
