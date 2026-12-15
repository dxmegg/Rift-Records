import zlib from "zlib";
import type {
  ChampionKillDeathPosition,
  TimelineData,
  TimelineEvent,
  TimelineFrame,
  TimelineStatus,
} from "../../shared/api";
import {
  MAYHEM_QUEUE_IDS,
  QUEUE_ID_CUSTOM,
  QUEUE_ID_MAYHEM_CUSTOM,
  TUTORIAL_QUEUE_IDS,
} from "../../shared/queues";
import { readHits } from "../../shared/deaths";
import { parseTimeline, wardPlacer, type ParsedTimeline } from "../timeline";
import { fetchMatchTimeline } from "../riot-api";
import { db } from "../db";
import { cachedQuery } from "./cache";
import { getIgnoredGameIds } from "./matches";
import {
  applyTargetFilter,
  type DataMode,
  type DataSource,
  type TargetFilter,
  type TargetGame,
} from "../../shared/data-download";
import { applyQueueFilter, participantFilter, ownerFilter } from "./filters";
import { invalidateDashboardCache } from "./dashboard-cache";

export interface TimelineBucket {
  minute: number;
  avgGold: number | null;
  avgCs: number | null;
  avgXp: number | null;
  avgLevel: number | null;
  avgGoldDiffVsLaneOpponent: number | null;
  avgCsDiffVsLaneOpponent: number | null;
  avgXpDiffVsLaneOpponent: number | null;
  sampleGames: number;
}

export interface ChampionTimelineAverages {
  buckets: TimelineBucket[];
  ahead10: number | null;
  itemsBought: number | null;
  comebacks: number | null;
  avgLevel6Ms?: number | null;
  avgLevel11Ms?: number | null;
  avgLevel16Ms?: number | null;
  level6Games?: number;
  level11Games?: number;
  level16Games?: number;
  winrateByGoldLead15: {
    behind1000plus: number | null;
    behind0to1000: number | null;
    ahead0to1000: number | null;
    ahead1000plus: number | null;
  } | null;
  goldLeadDistribution15: {
    behind1000plus: number;
    behind0to1000: number;
    ahead0to1000: number;
    ahead1000plus: number;
  } | null;
  spendingTimeline: Array<{ minute: number; averageItems: number | null }> | null;
}

const TIMELINE_EXCLUDED_QUEUE_IDS = new Set([
  ...MAYHEM_QUEUE_IDS,
  QUEUE_ID_CUSTOM,
  QUEUE_ID_MAYHEM_CUSTOM,
  ...TUTORIAL_QUEUE_IDS,
]);

// The match history service has no challenge counters for these, so their absence is no gap
export const NO_CHALLENGES_QUEUE_IDS = [900, 2000, 2010, 2020, 3140];

export function isTimelineSkippedQueue(queueId: number): boolean {
  return TIMELINE_EXCLUDED_QUEUE_IDS.has(queueId);
}

export async function fetchAndStoreTimeline(gameId: number, platform?: string): Promise<void> {
  try {
    const resolvedPlatform = platform?.trim() || resolveGamePlatform(gameId);
    if (!resolvedPlatform) throw new Error(`No platform found for game ${gameId}`);
    const raw = await fetchMatchTimeline(gameId, resolvedPlatform);
    const parsed = parseTimeline(raw);
    insertTimeline(gameId, parsed, raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    markTimelineFetchError(gameId, message);
    console.error("[db] fetchAndStoreTimeline failed:", { gameId, message });
    throw error;
  }
}

export function resolveGamePlatform(gameId: number): string | null {
  const row = db
    .prepare(
      `SELECT s.platform FROM match_participants mp
       JOIN summoner s ON s.puuid = mp.puuid
       WHERE mp.game_id = ? AND s.platform IS NOT NULL
       LIMIT 1`,
    )
    .get(gameId) as { platform: string } | undefined;
  return row?.platform ?? null;
}

// For a game with no known player to take the platform from: the platforms of the tracked
// accounts, and when the game started, to tell it from another server's game with the same id
export function platformGuesses(gameId: number): { platforms: string[]; created: number } {
  const platforms = db
    .prepare(
      "SELECT DISTINCT LOWER(platform) AS platform FROM visible_summoner WHERE platform != ''",
    )
    .all() as { platform: string }[];
  const game = db.prepare("SELECT game_creation FROM games WHERE game_id = ?").get(gameId) as
    | { game_creation: number }
    | undefined;
  return { platforms: platforms.map((row) => row.platform), created: game?.game_creation ?? 0 };
}

export function getTimelineStatus(gameId: number): TimelineStatus | null {
  const row = db
    .prepare(
      "SELECT game_id, fetched_at, frame_count, event_count, fetch_error FROM match_timeline_status WHERE game_id = ?",
    )
    .get(gameId) as TimelineStatus | undefined;
  return row ?? null;
}

// Enrich timelines with raw details, including ward owners missing from older imports.
function addPayloadDetails(gameId: number, frames: TimelineFrame[], events: TimelineEvent[]): void {
  const row = db
    .prepare("SELECT raw_gz FROM match_timeline_status WHERE game_id = ?")
    .get(gameId) as { raw_gz: Buffer | null } | undefined;
  if (!row?.raw_gz) return;
  const raw = JSON.parse(zlib.gunzipSync(row.raw_gz).toString("utf8"));
  const source: any[] = raw?.info?.frames ?? raw?.frames ?? [];
  for (const frame of frames) {
    const stats = source[frame.frame_index]?.participantFrames?.[frame.participant_id]?.damageStats;
    frame.damage = stats?.totalDamageDoneToChampions ?? null;
    frame.taken =
      typeof stats?.physicalDamageTaken === "number" &&
      typeof stats.magicDamageTaken === "number" &&
      typeof stats.trueDamageTaken === "number"
        ? {
            physical: stats.physicalDamageTaken,
            magic: stats.magicDamageTaken,
            true: stats.trueDamageTaken,
          }
        : null;
  }
  // event_index counts every event of every frame, in order
  const sourceEvents = source.flatMap((f) => f?.events ?? []);
  for (const event of events) {
    const rawEvent = sourceEvents[event.event_index];
    const hits = rawEvent?.victimDamageReceived;
    if (event.event_type === "CHAMPION_KILL" && Array.isArray(hits)) {
      event.damage_received = readHits(hits);
    }
    if (event.event_type === "ITEM_UNDO") {
      event.item_id = rawEvent?.beforeId || rawEvent?.afterId || null;
    }
    if (
      event.event_type === "WARD_PLACED" &&
      !event.participant_id &&
      rawEvent?.type === event.event_type &&
      rawEvent.timestamp === event.timestamp_ms
    ) {
      event.participant_id = wardPlacer(rawEvent);
    }
  }
}

export function getTimeline(gameId: number): TimelineData | null {
  const status = getTimelineStatus(gameId);
  if (status === null) {
    return null;
  }

  const frames = db
    .prepare(`
      SELECT frame_index, timestamp_ms, participant_id, puuid, level, xp, gold, cs,
             position_x, position_y, attack_damage, ability_power, armor, magic_resist,
             attack_speed, ability_haste, move_speed, max_health, current_health
      FROM match_timeline_frames
      WHERE game_id = ?
      ORDER BY frame_index, participant_id
    `)
    .all(gameId) as TimelineFrame[];
  const events = db
    .prepare(`
      SELECT event_index, timestamp_ms, event_type, participant_id, killer_id, victim_id,
             team_id, item_id, skill_slot, level_up_type, ward_type, building_type,
             monster_type, monster_subtype, position_x, position_y, assisting_participant_ids
      FROM match_timeline_events
      WHERE game_id = ?
      ORDER BY event_index
    `)
    .all(gameId) as TimelineEvent[];
  addPayloadDetails(gameId, frames, events);
  return { status, frames, events };
}

export function getChampionTimelineAverages(
  championId: number | null,
  patch?: string,
  queue?: number,
  account?: string,
): ChampionTimelineAverages {
  return cachedQuery(
    "getChampionTimelineAverages",
    [championId, patch, queue, account],
    30_000,
    () => {
      const participant = participantFilter(patch, undefined, "mp");
      const where = [participant.sql, "s.frame_count > 0"];
      const params: any[] = [];
      if (championId !== null) {
        where.splice(1, 0, "mp.champion_id = ?");
      }
      params.push(...participant.params);
      if (championId !== null) params.push(championId);
      where.push(ownerFilter("mp", account));
      if (account && account !== "all") params.push(account);
      applyQueueFilter(where, params, queue, "g");

      const games = db
        .prepare(`
      SELECT g.game_id AS gameId,
             mp.participant_id AS ownerParticipantId,
             mp.team_id AS ownerTeamId,
             mp.team_position AS ownerPosition,
             mp.win AS win
      FROM match_participants mp
      JOIN games g ON g.game_id = mp.game_id
      JOIN match_timeline_status s ON s.game_id = g.game_id
      WHERE ${where.join(" AND ")}
    `)
        .all(...params) as Array<{
        gameId: number;
        ownerParticipantId: number;
        ownerTeamId: number;
        ownerPosition: string | null;
        win: number;
      }>;

      const targetMinutes = [5, 10, 15, 20, 25, 30];
      const buckets = targetMinutes.map((minute) => ({
        minute,
        gold: [] as number[],
        cs: [] as number[],
        xp: [] as number[],
        level: [] as number[],
        goldDiff: [] as number[],
        csDiff: [] as number[],
        xpDiff: [] as number[],
        sampleGames: 0,
      }));
      const findClosestFrame = (
        frames: TimelineFrame[],
        participantId: number,
        minute: number,
      ): TimelineFrame | null => {
        const targetMs = minute * 60_000;
        let closest: TimelineFrame | null = null;
        let closestDistance = Number.POSITIVE_INFINITY;
        for (const frame of frames) {
          if (frame.participant_id !== participantId) continue;
          const distance = Math.abs(frame.timestamp_ms - targetMs);
          if (distance <= 60_000 && distance < closestDistance) {
            closest = frame;
            closestDistance = distance;
          }
        }
        return closest;
      };
      const average = (values: number[]) =>
        values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

      const opponentQuery = db.prepare(`
    SELECT participant_id AS participantId
    FROM match_participants
    WHERE game_id = ?
      AND team_id != ?
      AND team_position = ?
      AND team_position IS NOT NULL
      AND team_position != ''
    ORDER BY participant_id
    LIMIT 1
  `);
      const framesQuery = db.prepare(`
    SELECT frame_index, timestamp_ms, participant_id, puuid, level, xp, gold, cs,
           position_x, position_y, attack_damage, ability_power, armor, magic_resist,
           attack_speed, ability_haste, move_speed, max_health, current_health
    FROM match_timeline_frames
    WHERE game_id = ?
      AND participant_id IN (?, ?)
    ORDER BY timestamp_ms
  `);
      const itemPurchasesQuery = db.prepare(`
    SELECT CAST(timestamp_ms / 60000 AS INTEGER) AS minute, COUNT(*) AS count
    FROM match_timeline_events
    WHERE game_id = ? AND participant_id = ? AND event_type = 'ITEM_PURCHASED'
    GROUP BY minute
  `);
      const levelMilestonesQuery = db.prepare(`
    SELECT
      MIN(CASE WHEN level >= 6 THEN timestamp_ms END) AS level6Ms,
      MIN(CASE WHEN level >= 11 THEN timestamp_ms END) AS level11Ms,
      MIN(CASE WHEN level >= 16 THEN timestamp_ms END) AS level16Ms
    FROM match_timeline_frames
    WHERE game_id = ? AND participant_id = ?
  `);
      const goldLead15: Array<{ diff: number; win: number }> = [];
      const goldLead10: number[] = [];
      const itemCounts: number[] = [];
      const spendingCounts = [0, 0, 0, 0, 0, 0];
      const level6Times: number[] = [];
      const level11Times: number[] = [];
      const level16Times: number[] = [];

      for (const game of games) {
        const milestones = levelMilestonesQuery.get(game.gameId, game.ownerParticipantId) as {
          level6Ms: number | null;
          level11Ms: number | null;
          level16Ms: number | null;
        };
        if (milestones.level6Ms != null) level6Times.push(milestones.level6Ms);
        if (milestones.level11Ms != null) level11Times.push(milestones.level11Ms);
        if (milestones.level16Ms != null) level16Times.push(milestones.level16Ms);
        const purchases = itemPurchasesQuery.all(game.gameId, game.ownerParticipantId) as Array<{
          minute: number;
          count: number;
        }>;
        itemCounts.push(purchases.reduce((sum, purchase) => sum + purchase.count, 0));
        for (const purchase of purchases) {
          if (purchase.minute >= 0 && purchase.minute < 30) {
            spendingCounts[Math.min(Math.floor(purchase.minute / 5), 5)] += purchase.count;
          }
        }
        const opponent =
          game.ownerPosition == null || game.ownerPosition === ""
            ? null
            : (opponentQuery.get(game.gameId, game.ownerTeamId, game.ownerPosition) as
                | { participantId: number }
                | undefined);
        const frames = framesQuery.all(
          game.gameId,
          game.ownerParticipantId,
          opponent?.participantId ?? -1,
        ) as TimelineFrame[];
        for (const bucket of buckets) {
          const ownerFrame = findClosestFrame(frames, game.ownerParticipantId, bucket.minute);
          if (!ownerFrame) continue;
          bucket.sampleGames += 1;
          if (ownerFrame.gold != null) bucket.gold.push(ownerFrame.gold);
          if (ownerFrame.cs != null) bucket.cs.push(ownerFrame.cs);
          if (ownerFrame.xp != null) bucket.xp.push(ownerFrame.xp);
          if (ownerFrame.level != null) bucket.level.push(ownerFrame.level);
          if (!opponent) continue;
          const opponentFrame = findClosestFrame(frames, opponent.participantId, bucket.minute);
          if (!opponentFrame) continue;
          if (ownerFrame.gold != null && opponentFrame.gold != null) {
            const goldDiff = ownerFrame.gold - opponentFrame.gold;
            bucket.goldDiff.push(goldDiff);
            if (bucket.minute === 10) goldLead10.push(goldDiff);
            if (bucket.minute === 15) goldLead15.push({ diff: goldDiff, win: game.win });
          }
          if (ownerFrame.cs != null && opponentFrame.cs != null) {
            bucket.csDiff.push(ownerFrame.cs - opponentFrame.cs);
          }
          if (ownerFrame.xp != null && opponentFrame.xp != null) {
            bucket.xpDiff.push(ownerFrame.xp - opponentFrame.xp);
          }
        }
      }

      const result = buckets.map((bucket) => ({
        minute: bucket.minute,
        avgGold: average(bucket.gold),
        avgCs: average(bucket.cs),
        avgXp: average(bucket.xp),
        avgLevel: average(bucket.level),
        avgGoldDiffVsLaneOpponent: average(bucket.goldDiff),
        avgCsDiffVsLaneOpponent: average(bucket.csDiff),
        avgXpDiffVsLaneOpponent: average(bucket.xpDiff),
        sampleGames: bucket.sampleGames,
      }));
      const bucketName = (diff: number) =>
        diff <= -1000
          ? "behind1000plus"
          : diff < 0
            ? "behind0to1000"
            : diff < 1000
              ? "ahead0to1000"
              : "ahead1000plus";
      const goldLeadDistribution15 = goldLead15.reduce(
        (counts, entry) => {
          counts[bucketName(entry.diff)]++;
          return counts;
        },
        {
          behind1000plus: 0,
          behind0to1000: 0,
          ahead0to1000: 0,
          ahead1000plus: 0,
        },
      );
      const winrateByGoldLead15 = Object.fromEntries(
        Object.entries(goldLeadDistribution15).map(([name]) => {
          const entries = goldLead15.filter((entry) => bucketName(entry.diff) === name);
          return [
            name,
            entries.length === 0
              ? null
              : (entries.filter((entry) => entry.win === 1).length / entries.length) * 100,
          ];
        }),
      ) as ChampionTimelineAverages["winrateByGoldLead15"];
      return {
        buckets: result,
        ahead10:
          goldLead10.length === 0
            ? null
            : goldLead10.filter((diff) => diff > 0).length / goldLead10.length,
        itemsBought: itemCounts.length === 0 ? null : average(itemCounts),
        comebacks:
          goldLead15.length === 0
            ? null
            : goldLead15.filter((entry) => entry.diff < 0 && entry.win === 1).length,
        winrateByGoldLead15,
        goldLeadDistribution15: goldLead15.length === 0 ? null : goldLeadDistribution15,
        spendingTimeline:
          itemCounts.length === 0
            ? null
            : spendingCounts.map((count, index) => ({
                minute: index * 5,
                averageItems: count / itemCounts.length,
              })),
        avgLevel6Ms: level6Times.length >= 3 ? average(level6Times) : null,
        avgLevel11Ms: level11Times.length >= 3 ? average(level11Times) : null,
        avgLevel16Ms: level16Times.length >= 3 ? average(level16Times) : null,
        level6Games: level6Times.length,
        level11Games: level11Times.length,
        level16Games: level16Times.length,
      };
    },
  );
}

export function getChampionKillDeathPositions(
  championId: number,
  limit = 500,
  account?: string,
): ChampionKillDeathPosition[] {
  return cachedQuery("getChampionKillDeathPositions", [championId, limit, account], 30_000, () => {
    const cappedLimit = Math.min(Math.max(Math.trunc(limit), 1), 5000);
    const ownerScope =
      account === "all"
        ? "mp.puuid IN (SELECT puuid FROM visible_summoner)"
        : account
          ? "mp.puuid = ?"
          : "mp.puuid IN (SELECT puuid FROM visible_summoner)";
    const params: Array<number | string> = [championId];
    if (account && account !== "all") params.push(account);

    return db
      .prepare(`
      WITH tracked_participants AS (
        SELECT mp.game_id, mp.participant_id
        FROM match_participants mp
        WHERE mp.champion_id = ?
          AND ${ownerScope}
      ),
      positions AS (
        SELECT
          (
            SELECT f.position_x
            FROM match_timeline_frames f
            WHERE f.game_id = ev.game_id
              AND f.participant_id = ev.killer_id
              AND f.timestamp_ms <= ev.timestamp_ms
            ORDER BY f.timestamp_ms DESC
            LIMIT 1
          ) AS x,
          (
            SELECT f.position_y
            FROM match_timeline_frames f
            WHERE f.game_id = ev.game_id
              AND f.participant_id = ev.killer_id
              AND f.timestamp_ms <= ev.timestamp_ms
            ORDER BY f.timestamp_ms DESC
            LIMIT 1
          ) AS y,
          'kill' AS kind,
          ev.timestamp_ms AS timestampMs
        FROM match_timeline_events ev
        JOIN tracked_participants tp
          ON tp.game_id = ev.game_id
         AND tp.participant_id = ev.killer_id
        WHERE ev.event_type = 'CHAMPION_KILL'

        UNION ALL

        SELECT
          (
            SELECT f.position_x
            FROM match_timeline_frames f
            WHERE f.game_id = ev.game_id
              AND f.participant_id = ev.victim_id
              AND f.timestamp_ms <= ev.timestamp_ms
            ORDER BY f.timestamp_ms DESC
            LIMIT 1
          ) AS x,
          (
            SELECT f.position_y
            FROM match_timeline_frames f
            WHERE f.game_id = ev.game_id
              AND f.participant_id = ev.victim_id
              AND f.timestamp_ms <= ev.timestamp_ms
            ORDER BY f.timestamp_ms DESC
            LIMIT 1
          ) AS y,
          'death' AS kind,
          ev.timestamp_ms AS timestampMs
        FROM match_timeline_events ev
        JOIN tracked_participants tp
          ON tp.game_id = ev.game_id
         AND tp.participant_id = ev.victim_id
        WHERE ev.event_type = 'CHAMPION_KILL'
      )
      SELECT x, y, kind, timestampMs
      FROM positions
      WHERE x IS NOT NULL AND y IS NOT NULL
      LIMIT ?
    `)
      .all(...params, cappedLimit) as ChampionKillDeathPosition[];
  });
}

export function insertTimeline(gameId: number, parsed: ParsedTimeline, rawPayload: any): void {
  writeTimeline(gameId, parsed, zlib.gzipSync(JSON.stringify(rawPayload)), Date.now());
  invalidateDashboardCache();
  console.log("[db] insertTimeline done:", {
    gameId,
    frameCount: parsed.frames.length,
    eventCount: parsed.events.length,
  });
}

// The write alone, for a caller that already holds the compressed payload and does its own
// bookkeeping. The statements are prepared once, so an import of thousands of timelines
// builds one writer and reuses it.
export function createTimelineWriter(): (
  gameId: number,
  parsed: ParsedTimeline,
  rawGz: Buffer,
  fetchedAt: number,
) => void {
  const insertStatus = db.prepare(`
    INSERT OR REPLACE INTO match_timeline_status
      (game_id, fetched_at, frame_count, event_count, fetch_error, raw_gz)
    VALUES (?, ?, ?, ?, NULL, ?)
  `);
  const deleteFrames = db.prepare("DELETE FROM match_timeline_frames WHERE game_id = ?");
  const deleteEvents = db.prepare("DELETE FROM match_timeline_events WHERE game_id = ?");
  // Counted again from the new timeline the next time the death summary is opened
  const deleteDeaths = db.prepare("DELETE FROM timeline_deaths WHERE game_id = ?");
  // A game with no timeline yet has nothing to clear
  const hasTimeline = db
    .prepare(`
      SELECT EXISTS(SELECT 1 FROM match_timeline_status WHERE game_id = @id)
          OR EXISTS(SELECT 1 FROM match_timeline_frames WHERE game_id = @id)
          OR EXISTS(SELECT 1 FROM match_timeline_events WHERE game_id = @id)
    `)
    .pluck();
  // Rows go in 40 per statement (about 900 parameters, far under SQLite's limit); the tail of
  // fewer rows uses the single-row statement
  const BATCH = 40;
  const batchWriter = <T>(sql: string, columns: string[], values: (row: T) => unknown[]) => {
    const group = `(${columns.map(() => "?").join(", ")})`;
    const single = db.prepare(`${sql} VALUES ${group}`);
    const many = db.prepare(`${sql} VALUES ${Array(BATCH).fill(group).join(", ")}`);
    return (gameId: number, rows: T[]) => {
      let i = 0;
      for (; i + BATCH <= rows.length; i += BATCH) {
        many.run(...rows.slice(i, i + BATCH).flatMap((row) => [gameId, ...values(row)]));
      }
      for (; i < rows.length; i++) single.run(gameId, ...values(rows[i]));
    };
  };
  const frameColumns = [
    "frame_index",
    "timestamp_ms",
    "participant_id",
    "puuid",
    "level",
    "xp",
    "gold",
    "cs",
    "position_x",
    "position_y",
    "jungle_minions_killed",
    "time_enemy_spent_controlled",
    "attack_damage",
    "ability_power",
    "armor",
    "magic_resist",
    "attack_speed",
    "ability_haste",
    "move_speed",
    "max_health",
    "current_health",
  ] as const;
  const eventColumns = [
    "event_index",
    "timestamp_ms",
    "event_type",
    "participant_id",
    "killer_id",
    "victim_id",
    "team_id",
    "item_id",
    "skill_slot",
    "level_up_type",
    "ward_type",
    "building_type",
    "monster_type",
    "monster_subtype",
    "bounty_gold",
    "shutdown_bounty",
    "kill_streak_length",
    "assisting_participant_ids",
    "position_x",
    "position_y",
  ] as const;
  const writeFrames = batchWriter<ParsedTimeline["frames"][number]>(
    `INSERT INTO match_timeline_frames (game_id, ${frameColumns.join(", ")})`,
    ["game_id", ...frameColumns],
    (frame) => frameColumns.map((column) => frame[column]),
  );
  const writeEvents = batchWriter<ParsedTimeline["events"][number]>(
    `INSERT INTO match_timeline_events (game_id, ${eventColumns.join(", ")})`,
    ["game_id", ...eventColumns],
    (event) => eventColumns.map((column) => event[column]),
  );

  const write = db.transaction(
    (gameId: number, parsed: ParsedTimeline, rawGz: Buffer, fetchedAt: number) => {
      if (hasTimeline.get({ id: gameId })) {
        deleteFrames.run(gameId);
        deleteEvents.run(gameId);
        deleteDeaths.run(gameId);
      }
      insertStatus.run(gameId, fetchedAt, parsed.frames.length, parsed.events.length, rawGz);
      writeFrames(gameId, parsed.frames);
      writeEvents(gameId, parsed.events);
    },
  );
  return write;
}

export function writeTimeline(
  gameId: number,
  parsed: ParsedTimeline,
  rawGz: Buffer,
  fetchedAt: number,
): void {
  createTimelineWriter()(gameId, parsed, rawGz, fetchedAt);
}

export function markTimelineFetchError(gameId: number, error: string): void {
  db.prepare(`
    INSERT OR REPLACE INTO match_timeline_status
      (game_id, fetched_at, frame_count, event_count, fetch_error, raw_gz)
    VALUES (?, ?, 0, 0, ?, NULL)
  `).run(gameId, Date.now(), error);
}

export function reparsedTimelines(limit: number, gameIds?: readonly number[]): number {
  // Reads stored raw_gz from match_timeline_status, re-parses with the current
  // parseTimeline, and rewrites frames + events. Used after a parser fix so we
  // don't have to re-fetch from Riot. With a list, only those games (the repair of chosen games).
  const only = gameIds ? "AND game_id IN (SELECT value FROM json_each(?))" : "";
  const rows = db
    .prepare(
      `SELECT game_id, raw_gz FROM match_timeline_status WHERE raw_gz IS NOT NULL ${only} LIMIT ?`,
    )
    .all(...(gameIds ? [JSON.stringify(gameIds)] : []), limit) as Array<{
    game_id: number;
    raw_gz: Buffer;
  }>;
  let updated = 0;
  for (const row of rows) {
    try {
      const raw = JSON.parse(zlib.gunzipSync(row.raw_gz).toString("utf8"));
      const parsed = parseTimeline(raw);
      insertTimeline(row.game_id, parsed, raw);
      updated++;
    } catch (err) {
      console.warn(`[db] reparsedTimelines failed for ${row.game_id}:`, err);
    }
  }
  console.log(`[db] reparsedTimelines: ${updated}/${rows.length} timelines rewritten`);
  return updated;
}

// Own games of any queue still missing the full timeline or the extra match numbers, newest
// first. Both halves are checked: Riot API imports have ARAM timelines without the numbers, and
// the League client's Mayhem timelines have no skill order.
export function listGamesMissingFullData(puuid?: string): Array<{
  game_id: number;
  game_creation: number;
  queue_id: number;
  game_version: string | null;
}> {
  return db
    .prepare(`
      SELECT g.game_id, g.game_creation, g.queue_id, g.game_version
      FROM games g
      WHERE g.source != 'search-import'
        -- the history service does not hold custom Mayhem games (0 ids for q_3270 and q_0)
        AND g.queue_id != ${QUEUE_ID_MAYHEM_CUSTOM}
        AND (? IS NULL OR g.puuid = ?)
        AND NOT (
          CASE WHEN g.queue_id IN (${NO_CHALLENGES_QUEUE_IDS.join(", ")})
            -- nothing more to expect than the timeline, and some modes have no skill events
            THEN EXISTS (SELECT 1 FROM match_timeline_status s
                         WHERE s.game_id = g.game_id AND s.frame_count > 0)
            ELSE EXISTS (SELECT 1 FROM match_participant_challenges c
                         WHERE c.game_id = g.game_id AND c.challenge_key = 'totalTimeSpentDead')
              AND EXISTS (SELECT 1 FROM match_timeline_events e
                          WHERE e.game_id = g.game_id AND e.event_type = 'SKILL_LEVEL_UP')
          END
        )
      ORDER BY g.game_creation DESC
    `)
    .all(puuid ?? null, puuid ?? null) as Array<{
    game_id: number;
    game_creation: number;
    queue_id: number;
    game_version: string | null;
  }>;
}
// Every stored game of an account, newest first, with the frames of its stored timeline
export function listAccountGames(puuid: string): Array<{
  game_id: number;
  game_creation: number;
  queue_id: number;
  game_version: string | null;
  frame_count: number;
}> {
  return db
    .prepare(`
      SELECT g.game_id, g.game_creation, g.queue_id, g.game_version,
             COALESCE((SELECT s.frame_count FROM match_timeline_status s
                       WHERE s.game_id = g.game_id), 0) AS frame_count
      FROM games g
      WHERE g.source != 'search-import' AND g.puuid = ?
      ORDER BY g.game_creation DESC
    `)
    .all(puuid) as Array<{
    game_id: number;
    game_creation: number;
    queue_id: number;
    game_version: string | null;
    frame_count: number;
  }>;
}

// Stored games a download run works through, shared by the run and its plan so both count the
// same. Gap fills leave out games a source already answered it does not have; the history service
// has no custom Mayhem games (the League client can still hold their timeline).
export function listDownloadTargets(
  puuid: string,
  source: DataSource,
  mode: DataMode,
  filter: TargetFilter | undefined,
): { games: TargetGame[]; setAside: number[] } {
  let games: TargetGame[] =
    source === "lcu-timeline"
      ? listAccountGames(puuid).filter((game) => game.frame_count === 0)
      : (mode === "missing" ? listGamesMissingFullData(puuid) : listAccountGames(puuid)).filter(
          (game) => game.queue_id !== QUEUE_ID_MAYHEM_CUSTOM,
        );
  // Ids, so several lists can be counted together without counting a game twice
  let setAside: number[] = [];
  if (mode === "missing") {
    const ignored = getIgnoredGameIds();
    // Only those the targets pick, so a narrowed plan does not count the whole account
    setAside = applyTargetFilter(
      games.filter((game) => ignored.has(game.game_id)),
      filter,
    ).map((game) => game.game_id);
    games = games.filter((game) => !ignored.has(game.game_id));
  }
  return { games: applyTargetFilter(games, filter), setAside };
}
