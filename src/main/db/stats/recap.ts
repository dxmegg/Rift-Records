import { db } from "../../db";
import type { RecapGame } from "../../../shared/api";
import { cachedQuery, DEFAULT_TTL_MS } from "../cache";
import { applyQueueFilter, EXCLUDED_STATS_SQL, statsSource } from "../filters";

// One light row per saved game. The page cuts them into months and years itself, so changing the
// period asks for nothing.
export function getRecapGames(queue?: number, account?: string): RecapGame[] {
  return cachedQuery("getRecapGames", [queue, account], DEFAULT_TTL_MS, () => {
    const source = statsSource(account);
    const where = ["g.is_remake = 0", source.accountFilter];
    const params: (string | number)[] = account && account !== "all" ? [account] : [];
    applyQueueFilter(where, params, queue);
    where.push(`g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`);
    return db
      .prepare(
        `SELECT g.game_id, ${source.table === "player_stats" ? "g" : "ps"}.puuid, g.game_creation, g.game_duration, ps.champion_id, ps.win, ps.kills,
                ps.deaths, ps.assists, ps.total_damage_dealt AS damage,
                ps.total_damage_taken AS taken, ps.total_heal AS heal, ps.gold_earned AS gold,
                ps.score, IFNULL(ps.penta_kills, 0) AS penta_kills
         FROM games g JOIN ${source.table} ps ON g.game_id = ps.game_id
         WHERE ${where.join(" AND ")}
         ORDER BY g.game_creation, g.game_id
         LIMIT 100000`,
      )
      .all(...params) as RecapGame[];
  });
}
