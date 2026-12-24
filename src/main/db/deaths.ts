import zlib from "zlib";
import type { DeathSummary, DeathSummaryFilter } from "../../shared/api";
import { storedDeaths, summarizeDeaths, type DeathGame } from "../../shared/deaths";
import { db } from "../db";
import { cachedQuery, invalidateAllCaches, DEFAULT_TTL_MS } from "./cache";
import { applyQueueFilter, statsSource, EXCLUDED_STATS_SQL } from "./filters";

type Progress = (done: number, total: number) => void;

let filling: Promise<void> | null = null;

async function fill(onProgress: Progress): Promise<void> {
  const ids = db
    .prepare(`
      SELECT s.game_id FROM match_timeline_status s JOIN games g ON g.game_id = s.game_id
      WHERE s.raw_gz IS NOT NULL AND s.frame_count > 0
        AND NOT EXISTS (SELECT 1 FROM timeline_deaths d WHERE d.game_id = s.game_id)
    `)
    .pluck()
    .all() as number[];
  const read = db.prepare("SELECT raw_gz FROM match_timeline_status WHERE game_id = ?").pluck();
  const write = db.prepare(
    "INSERT OR REPLACE INTO timeline_deaths (game_id, deaths) VALUES (?, ?)",
  );
  const chunk = db.transaction((part: number[]) => {
    for (const id of part) {
      // Deleted or fetched again while this waited between chunks
      const rawGz = read.get(id) as Buffer | null | undefined;
      if (!rawGz) continue;
      try {
        const raw = JSON.parse(zlib.gunzipSync(rawGz).toString("utf8"));
        write.run(id, JSON.stringify(storedDeaths(raw)));
      } catch (err) {
        // The game then counts as having no timeline and is tried again next time
        console.warn(`[db] deaths of ${id} could not be read:`, err);
      }
    }
  });
  // Small chunks with a pause, so the window keeps answering
  for (let i = 0; i < ids.length; i += 5) {
    chunk(ids.slice(i, i + 5));
    onProgress(Math.min(i + 5, ids.length), ids.length);
    await new Promise((resolve) => setImmediate(resolve));
  }
  // A summary kept from before these games were counted is out of date
  if (ids.length > 0) invalidateAllCaches();
}

// Counts the deaths of every timeline not counted yet; callers at the same time share one run
export function fillTimelineDeaths(onProgress: Progress): Promise<void> {
  filling ??= fill(onProgress).finally(() => {
    filling = null;
  });
  return filling;
}

export function getDeathSummary(filter: DeathSummaryFilter): DeathSummary {
  const { queue, account, days, patch, championId } = filter;
  return cachedQuery(
    "getDeathSummary",
    [queue, account, days, patch, championId],
    DEFAULT_TTL_MS,
    () => summaryFromDb(filter),
  );
}

// Reads every matching game, so the result is kept for a moment
function summaryFromDb(filter: DeathSummaryFilter): DeathSummary {
  const { queue, account, days, patch, championId } = filter;
  const source = statsSource(account, championId !== null ? "champion" : "game");
  const where = ["g.is_remake = 0", source.accountFilter];
  const params: unknown[] = account && account !== "all" ? [account] : [];
  applyQueueFilter(where, params as any[], queue);
  where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
  if (patch !== undefined) {
    where.push("g.game_version = ?");
    params.push(patch);
  }
  if (days !== null) {
    where.push("g.game_creation >= ?");
    params.push(Date.now() - days * 86_400_000);
  }
  const ownerPuuid = source.table === "tracked_game_stats" ? "ps.puuid" : "g.puuid";
  const rows = db
    .prepare(`
      SELECT g.game_id, mp.participant_id, mp.champion_id, d.deaths
      FROM games g
      JOIN ${source.table} ps ON ps.game_id = g.game_id
      JOIN match_participants mp ON mp.game_id = g.game_id AND mp.puuid = ${ownerPuuid}
      LEFT JOIN timeline_deaths d ON d.game_id = g.game_id
      WHERE ${where.join(" AND ")}
    `)
    .all(...params) as Array<{
    game_id: number;
    participant_id: number;
    champion_id: number;
    deaths: string | null;
  }>;

  const counted = rows.filter((r) => r.deaths !== null);
  // In Arena the side is the subteam, elsewhere the team
  const players = new Map<number, Array<{ slot: number; champion: number; side: number }>>();
  for (const p of db
    .prepare(`
      SELECT game_id, participant_id AS slot, champion_id AS champion,
             COALESCE(NULLIF(player_subteam_id, 0), team_id) AS side
      FROM match_participants
      WHERE game_id IN (SELECT value FROM json_each(?))
    `)
    .all(JSON.stringify(counted.map((r) => r.game_id))) as Array<{
    game_id: number;
    slot: number;
    champion: number;
    side: number;
  }>) {
    const list = players.get(p.game_id) ?? [];
    list.push(p);
    players.set(p.game_id, list);
  }

  const games: DeathGame[] = counted.map((r) => {
    const list = players.get(r.game_id) ?? [];
    const side = list.find((p) => p.slot === r.participant_id)?.side;
    return {
      participantId: r.participant_id,
      championId: r.champion_id,
      enemies: new Map(list.filter((p) => p.side !== side).map((p) => [p.slot, p.champion])),
      deaths: JSON.parse(r.deaths ?? "[]"),
    };
  });
  return {
    ...summarizeDeaths(games, championId),
    withoutTimeline: rows.filter(
      (r) => r.deaths === null && (championId === null || r.champion_id === championId),
    ).length,
  };
}
