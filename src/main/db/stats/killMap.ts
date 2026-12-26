import { db } from "../../db";
import type { DeathSummaryFilter, KillMapMode } from "../../../shared/api";
import { minimapForGameMode, modeLabel } from "../../../shared/queues";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import { applyQueueFilter, statsSource, EXCLUDED_STATS_SQL } from "../filters";

// Game units per cell: about forty cells across the Howling Abyss
const CELL = 320;

// Where the player died and killed, counted per map cell, side and mode. The filter is the one of
// the death summary, so both cover the same games.
export function getKillMap(filter: DeathSummaryFilter): KillMapMode[] {
  const { queue, account, days, patch, championId } = filter;
  return cachedQuery(
    "getKillMap",
    [queue, account, days, patch, championId],
    DEFAULT_TTL_MS,
    () => {
      const source = statsSource(account, championId !== null ? "champion" : "game");
      const where = ["g.is_remake = 0", source.accountFilter];
      const params: (string | number)[] = account && account !== "all" ? [account] : [];
      applyQueueFilter(where, params, queue);
      where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
      if (patch !== undefined) {
        where.push("g.game_version = ?");
        params.push(patch);
      }
      if (days !== null) {
        where.push("g.game_creation >= ?");
        params.push(Date.now() - days * 86_400_000);
      }
      if (championId !== null) {
        where.push("ps.champion_id = ?");
        params.push(championId);
      }
      const puuid = source.table === "tracked_game_stats" ? "ps.puuid" : "g.puuid";
      const mine = `
      SELECT g.game_id, g.queue_id, g.game_mode, mp.participant_id, mp.team_id
      FROM games g
      JOIN ${source.table} ps ON ps.game_id = g.game_id
      JOIN match_participants mp ON mp.game_id = g.game_id AND mp.puuid = ${puuid}
      WHERE ${where.join(" AND ")}`;
      const games = db
        .prepare(
          `WITH mine AS MATERIALIZED (${mine})
         SELECT queue_id AS queueId, game_mode AS gameMode, team_id AS team, COUNT(*) AS games
         FROM mine
         WHERE EXISTS (SELECT 1 FROM match_timeline_events e WHERE e.game_id = mine.game_id)
         GROUP BY queue_id, game_mode, team_id LIMIT 500`,
        )
        .all(...params) as { queueId: number; gameMode: string; team: number; games: number }[];
      const cells = db
        .prepare(
          `WITH mine AS MATERIALIZED (${mine})
         SELECT mine.queue_id AS queueId, mine.game_mode AS gameMode, mine.team_id AS team,
                e.position_x / ${CELL} AS x, e.position_y / ${CELL} AS y,
                SUM(e.victim_id = mine.participant_id) AS deaths,
                SUM(e.killer_id = mine.participant_id) AS kills
         FROM mine CROSS JOIN match_timeline_events e ON e.game_id = mine.game_id
         WHERE e.event_type = 'CHAMPION_KILL' AND e.position_x IS NOT NULL
           AND e.position_y IS NOT NULL
           AND (e.victim_id = mine.participant_id OR e.killer_id = mine.participant_id)
         GROUP BY queueId, gameMode, team, x, y LIMIT 50000`,
        )
        .all(...params) as {
        queueId: number;
        gameMode: string;
        team: number;
        x: number;
        y: number;
        deaths: number | null;
        kills: number | null;
      }[];

      // Several queues are one mode; a mode on two maps keeps them apart
      const modes = new Map<string, KillMapMode>();
      const modeOf = (row: { queueId: number; gameMode: string }) => {
        const label = modeLabel(row.queueId);
        const key = `${label}|${minimapForGameMode(row.gameMode)?.image ?? row.gameMode}`;
        const mode = modes.get(key) ?? {
          label,
          gameMode: row.gameMode,
          cellSize: CELL,
          games: {},
          cells: [],
        };
        modes.set(key, mode);
        return mode;
      };
      for (const row of games) {
        const mode = modeOf(row);
        mode.games[row.team] = (mode.games[row.team] ?? 0) + row.games;
      }
      const byCell = new Map<string, KillMapMode["cells"][number]>();
      for (const row of cells) {
        const mode = modeOf(row);
        const key = `${mode.label}|${mode.gameMode}|${row.team}|${row.x}|${row.y}`;
        let cell = byCell.get(key);
        if (!cell) {
          cell = {
            team: row.team,
            x: Math.floor(row.x),
            y: Math.floor(row.y),
            deaths: 0,
            kills: 0,
          };
          byCell.set(key, cell);
          mode.cells.push(cell);
        }
        cell.deaths += row.deaths ?? 0;
        cell.kills += row.kills ?? 0;
      }
      const played = (mode: KillMapMode) => Object.values(mode.games).reduce((a, b) => a + b, 0);
      return [...modes.values()].sort((a, b) => played(b) - played(a));
    },
  );
}
