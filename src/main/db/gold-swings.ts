import { db } from "../db";
import { ARENA_QUEUE_IDS } from "../../shared/queues";
import { cachedQuery, DEFAULT_TTL_MS } from "./cache";
import { sharedGamesFilter } from "./filters";

// A smaller gap comes and goes in most games
export const MIN_GOLD_SWING = 4000;

// The most gold the winning team was behind at any timeline frame, for games where that is at
// least MIN_GOLD_SWING. The same number is the lead the losing team gave away. Arena has more
// than two teams, so it has none.
function readSwings(where: string, params: unknown[]): Map<number, number> {
  const rows = db
    .prepare(
      `SELECT game_id AS gameId, -MIN(lead) AS swing
       FROM (
         SELECT f.game_id, SUM(CASE WHEN mp.win = 1 THEN f.gold ELSE -f.gold END) AS lead
         FROM games g
         CROSS JOIN match_timeline_frames f ON f.game_id = g.game_id
         JOIN match_participants mp
           ON mp.game_id = f.game_id AND mp.participant_id = f.participant_id
         WHERE g.is_remake = 0 AND g.queue_id NOT IN (${ARENA_QUEUE_IDS.join(", ")}) AND ${where}
         GROUP BY f.game_id, f.frame_index
       )
       GROUP BY game_id HAVING swing >= ${MIN_GOLD_SWING}
       LIMIT 100000`,
    )
    .all(...params) as { gameId: number; swing: number }[];
  return new Map(rows.map((row) => [row.gameId, row.swing]));
}

export const goldSwingsOf = (gameIds: number[]): Map<number, number> =>
  readSwings("g.game_id IN (SELECT value FROM json_each(?))", [JSON.stringify(gameIds)]);

export const allGoldSwings = (): Map<number, number> =>
  cachedQuery("allGoldSwings", [], DEFAULT_TTL_MS, () => readSwings(sharedGamesFilter("g"), []));
